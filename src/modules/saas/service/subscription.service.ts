import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as SaaSPlanRepository from '../repository/saasPlan.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertEntityAccess, assertTenantAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../../shared/errors/CustomErrors';
import { PreApproval, client as mpClient, cancelPreapproval, pausePreapproval, resumePreapproval, updatePreapprovalCard } from '../../../config/mercadopago';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import {
    buildNoticePayload, closeOnGateway, markCanceled, markReactivated, notifyCardUpdated, notifyPaymentLink, notifySubscriptionNotice,
} from './subscriptionLifecycle.service';
import type { SubscriptionNotice } from './subscriptionLifecycle.service';
import { createPaymentLink } from './saasCheckout.service';
import logger from '../../../config/logger';
import { readErrorProp, toErrorMessage } from '../../../shared/errors/errorUtils';
import { syncSubscription } from './saasWebhook.service';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { PaginationQuery } from '../../../shared/types/pagination';
import type { SaaSSubscription } from '../database/models';
import type { PurchasePlanInput, PaymentCardInput } from '../interfaces/subscription.interface';

// Facturas de la suscripción del tenant, de la más reciente a la más antigua.
export const listInvoices = async (tenantId: string, query: PaginationQuery, user: AuthenticatedUser) => {
    assertTenantAccess(user, tenantId);

    const found = await SaaSSubscriptionRepository.findByTenantId(tenantId);
    if (!found) throw new NotFoundError('La empresa no tiene una suscripción asociada.');

    return SaaSInvoiceRepository.findAllBySubscriptionId(Number(found.subscription.subscription_id), query);
};

// Vuelve a leer de MercadoPago los cobros y el estado de la suscripción de la empresa.
export const syncWithGateway = async (companyPublicId: string, user: AuthenticatedUser) => {
    const company = await CompanyRepository.findByPublicId(companyPublicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');
    const companyId = Number(company.company_id);

    await assertEntityAccess(user, companyId);

    const subscription = await SaaSSubscriptionRepository.findByCompanyId(companyId);
    if (!subscription) throw new NotFoundError('La empresa no tiene una suscripción asociada.');
    if (!subscription.gateway_subscription_id) throw new BadRequestError('La suscripción no está vinculada a MercadoPago.');

    await syncSubscription(subscription.gateway_subscription_id);
};

// Suscripción del tenant, solo para su dueño real.
const findOwnedSubscription = async (tenantId: string, user: AuthenticatedUser) => {
    const ownerUserId = await CompanyRepository.findOwnerUserIdByTenantId(tenantId);
    if (ownerUserId === null || ownerUserId !== user.user_id) {
        throw new ForbiddenError('Solo el dueño de la empresa puede gestionar la suscripción.');
    }

    const found = await SaaSSubscriptionRepository.findByTenantId(tenantId);
    if (!found) throw new NotFoundError('La empresa no tiene una suscripción asociada.');
    return found.subscription;
};

const describeGatewayError = (error: unknown) => String(readErrorProp(error, 'message') ?? toErrorMessage(error));
const isGatewayRejection = (error: unknown) => {
    const status = Number(readErrorProp(error, 'status'));
    return status >= 400 && status < 500 && status !== 429;
};

/**
 * Llamada a MercadoPago: si rechaza los datos responde 400 con `rejectedMessage`;
 * si falla (caída, límite de llamadas) responde 503 para reintentar.
 */
const callGateway = <T>(action: string, subscriptionId: number, call: () => Promise<T>, rejectedMessage = 'MercadoPago rechazó la operación.') => async (): Promise<T> => {
    try {
        return await call();
    } catch (error: unknown) {
        logger.warn(`[SubscriptionService] MercadoPago falló al ${action} la suscripción ${subscriptionId}: ${describeGatewayError(error)}`);
        if (isGatewayRejection(error)) throw new BadRequestError(rejectedMessage);
        throw new ServiceUnavailableError('MercadoPago no respondió. Intenta de nuevo en unos segundos.');
    }
};

// Preapproval de MercadoPago; null si ya no existe.
const findPreapproval = (preapprovalId: string) => new PreApproval(mpClient).get({ id: preapprovalId }).catch((error: unknown) => {
    if (Number(readErrorProp(error, 'status')) === 404) return null;
    throw error;
});

// Cancela en MercadoPago el preapproval de la suscripción si sigue abierto; si MercadoPago falla, lanza.
export const cancelOnGatewayOrThrow = async (subscription: SaaSSubscription) => {
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) return;

    const subscriptionId = Number(subscription.subscription_id);
    const preapproval = await callGateway('consultar', subscriptionId, () => findPreapproval(preapprovalId))();
    if (!preapproval || preapproval.status === 'cancelled') return;
    await callGateway('cancelar', subscriptionId, () => cancelPreapproval(preapprovalId), 'MercadoPago no permitió cancelar la suscripción.')();
};

/**
 * Cancela la suscripción activa o con pago atrasado del tenant: pausa los cobros en MercadoPago
 * y sigue vigente hasta fin de período, cuando el job la cancela definitivamente.
 */
export const cancelSubscription = async (tenantId: string, user: AuthenticatedUser) => {
    const subscription = await findOwnedSubscription(tenantId, user);

    const isCancelable = ['ACTIVE', 'PAST_DUE'].includes(subscription.status) && subscription.is_effective && !subscription.cancel_at_period_end;
    if (!isCancelable) throw new ConflictError('No tienes una suscripción activa para cancelar.');

    const preapprovalId = subscription.gateway_subscription_id;
    const subscriptionId = Number(subscription.subscription_id);
    const canceled = await markCanceled(subscription, preapprovalId
        ? callGateway('pausar', subscriptionId, () => pausePreapproval(preapprovalId))
        : undefined);
    if (!canceled) throw new ConflictError('La suscripción ya fue cancelada.');
    logger.info(`[SubscriptionService] Suscripción ${subscriptionId} cancelada por el dueño${preapprovalId ? ' — cobros pausados en MercadoPago' : ''}`);

    return { periodEnd: subscription.current_period_end };
};

/**
 * Reactiva la suscripción cancelada del tenant mientras sigue vigente: reanuda los cobros
 * en MercadoPago en sus mismas fechas, sin cobrar nada ahora.
 */
export const reactivateSubscription = async (tenantId: string, user: AuthenticatedUser) => {
    const subscription = await findOwnedSubscription(tenantId, user);

    const periodEnd = subscription.current_period_end;
    const isReactivable = subscription.status === 'CANCELED' && subscription.is_effective && !!periodEnd && periodEnd > new Date();
    if (!isReactivable) throw new ConflictError('No tienes una suscripción cancelada dentro de un período vigente.');

    const subscriptionId = Number(subscription.subscription_id);
    const preapprovalId = subscription.gateway_subscription_id;
    if (preapprovalId) {
        const preapproval = await callGateway('consultar', subscriptionId, () => new PreApproval(mpClient).get({ id: preapprovalId }))();
        if (preapproval.status !== 'paused') {
            throw new ConflictError('Tu suscripción fue cancelada en MercadoPago y ya no se puede reactivar. Podrás suscribirte de nuevo al terminar el período.');
        }
    }

    const reactivated = await markReactivated(subscription, preapprovalId
        ? callGateway('reanudar', subscriptionId, () => resumePreapproval(preapprovalId))
        : undefined);
    if (!reactivated) throw new ConflictError('La suscripción ya fue reactivada.');
    logger.info(`[SubscriptionService] Suscripción ${subscriptionId} reactivada por el dueño${preapprovalId ? ' — cobros reanudados en MercadoPago' : ''}`);

    return { periodEnd };
};

/**
 * Cambia la tarjeta de la suscripción activa del tenant (solo su dueño): los próximos cobros
 * se hacen con la tarjeta del token, sin cobrar nada ahora. Avisa al dueño por email.
 */
export const updatePaymentCard = async (tenantId: string, data: PaymentCardInput, user: AuthenticatedUser) => {
    const subscription = await findOwnedSubscription(tenantId, user);

    if (!['ACTIVE', 'PAST_DUE'].includes(subscription.status)) {
        throw new ConflictError('Solo puedes actualizar la tarjeta de una suscripción activa.');
    }
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) throw new BadRequestError('La suscripción no está vinculada a MercadoPago.');

    const subscriptionId = Number(subscription.subscription_id);
    const preapproval = await callGateway('actualizar la tarjeta de', subscriptionId,
        () => updatePreapprovalCard(preapprovalId, data.cardToken, data.deviceId),
        'MercadoPago rechazó la tarjeta. Revisa los datos o usa otra tarjeta.')();

    await SaaSSubscriptionRepository.update(subscription, {
        gateway_card_brand: preapproval.payment_method_id ? String(preapproval.payment_method_id) : data.paymentMethodId,
        gateway_card_type: data.paymentTypeId,
        gateway_card_last_four: data.lastFour,
    });
    logger.info(`[SubscriptionService] Suscripción ${subscriptionId}: tarjeta actualizada en MercadoPago`);
    await notifyCardUpdated(subscription);
};

// Datos del dueño para avisarle sobre su suscripción.
const findOwnerNotice = async (subscription: SaaSSubscription) => {
    const notice = await buildNoticePayload(subscription);
    if (!notice) throw new NotFoundError('No encontramos al dueño de la empresa titular.');
    return notice;
};

const sendPaymentLink = async (subscription: SaaSSubscription, notice: SubscriptionNotice, paymentUrl: string) => {
    const isSent = await notifyPaymentLink(notice, paymentUrl, subscription.payment_link_expires_at);
    if (!isSent) throw new ServiceUnavailableError('No pudimos enviar el correo con el link de pago. Intenta de nuevo.');
    logger.info(`[SubscriptionService] Suscripción ${subscription.subscription_id}: link de pago enviado al dueño`);
};

const PAYMENT_RECEIVED_MESSAGE = 'Ya recibimos tu pago y lo estamos confirmando con MercadoPago. Recarga la página en unos minutos.';

// Reenvía al dueño el link de pago vigente de su suscripción pendiente, tal como lo devuelve MercadoPago.
export const resendPaymentLink = async (tenantId: string, user: AuthenticatedUser): Promise<void> => {
    const subscription = await findOwnedSubscription(tenantId, user);
    const preapprovalId = subscription.gateway_subscription_id;
    const expiresAt = subscription.payment_link_expires_at;
    if (subscription.status !== 'PENDING' || !preapprovalId || !expiresAt || expiresAt <= new Date()) {
        throw new ConflictError('Tu link de pago ya no está vigente. Elige tu plan con "Adquirir plan".');
    }

    const preapproval = await callGateway('consultar', subscription.subscription_id, () => new PreApproval(mpClient).get({ id: preapprovalId }))();
    if (preapproval.status === 'authorized') {
        await syncSubscription(preapprovalId);
        throw new ConflictError(PAYMENT_RECEIVED_MESSAGE);
    }
    if (preapproval.status !== 'pending' || !preapproval.init_point) {
        throw new ConflictError('Tu link de pago ya no está vigente. Elige tu plan con "Adquirir plan".');
    }

    await sendPaymentLink(subscription, await findOwnerNotice(subscription), preapproval.init_point);
};

/**
 * Preapproval anterior que hay que cancelar en MercadoPago. Si está autorizado se sincroniza primero:
 * si eso devuelve la vigencia, el pago ya llegó y se corta; si no, se cancela (suspendida por falta de pago).
 */
const findPreviousLinkToCancel = async (subscription: SaaSSubscription): Promise<string | null> => {
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) return null;
    const subscriptionId = subscription.subscription_id;

    const preapproval = await callGateway('consultar', subscriptionId, () => new PreApproval(mpClient).get({ id: preapprovalId }))();
    if (preapproval.status === 'cancelled') return null;
    if (preapproval.status === 'authorized') {
        await callGateway('sincronizar', subscriptionId, () => syncSubscription(preapprovalId))();
        const synced = await SaaSSubscriptionRepository.findWithPlanById(Number(subscriptionId));
        if (synced?.is_effective) throw new ConflictError(PAYMENT_RECEIVED_MESSAGE);
    }
    return preapprovalId;
};

/**
 * Adquirir plan sin suscripción vigente: el dueño elige plan y período, se cancela el link anterior
 * y se le envía uno nuevo con el precio actual. La suscripción queda PENDING hasta el primer cobro.
 */
const startPurchase = async (tenantId: string, data: PurchasePlanInput, user: AuthenticatedUser): Promise<void> => {
    const subscription = await findOwnedSubscription(tenantId, user);
    if (subscription.is_effective) throw new ConflictError('Tu suscripción está vigente: no necesitas adquirir un plan.');

    const plan = await SaaSPlanRepository.findByPublicId(data.planPublicId);
    if (!plan?.is_active) throw new NotFoundError('El plan elegido no está disponible.');
    const notice = await findOwnerNotice(subscription);
    const previousLinkId = await findPreviousLinkToCancel(subscription);

    await SaaSSubscriptionRepository.update(subscription, { status: 'PENDING', cancel_at_period_end: false });
    if (previousLinkId) {
        await callGateway('cancelar el link anterior de', subscription.subscription_id, () => cancelPreapproval(previousLinkId))();
    }
    await SaaSSubscriptionRepository.update(subscription, {
        plan_id: plan.plan_id,
        billing_period: data.billingPeriod,
        payment_link_expires_at: null,
    });
    const paymentUrl = await createPaymentLink(subscription, plan, notice.ownerEmail);
    await sendPaymentLink(subscription, { ...notice, planName: plan.name }, paymentUrl);
};

const purchasesInProgress = new Set<string>();

// Adquirir plan con una sola compra en curso por tenant.
export const purchasePlan = async (tenantId: string, data: PurchasePlanInput, user: AuthenticatedUser): Promise<void> => {
    if (purchasesInProgress.has(tenantId)) throw new ConflictError('Ya estamos generando tu link de pago. Espera unos segundos.');
    purchasesInProgress.add(tenantId);
    try {
        await startPurchase(tenantId, data, user);
    } finally {
        purchasesInProgress.delete(tenantId);
    }
};

const HOUR_MS = 60 * 60 * 1000;

/**
 * Invalida los links de pago vencidos: los cancela en MercadoPago si siguen sin pagar,
 * o registra el cobro si el dueño alcanzó a pagar. Si MercadoPago falla, se reintenta en la próxima corrida.
 */
export const expirePaymentLinks = async (): Promise<number> => {
    const subscriptions = await SaaSSubscriptionRepository.findExpiredPaymentLinks();
    let expired = 0;
    for (const subscription of subscriptions) {
        const preapprovalId = subscription.gateway_subscription_id as string;
        try {
            const preapproval = await new PreApproval(mpClient).get({ id: preapprovalId });
            if (preapproval.status === 'pending') {
                await cancelPreapproval(preapprovalId);
                expired++;
            }
            if (preapproval.status === 'authorized') await syncSubscription(preapprovalId);
            await SaaSSubscriptionRepository.update(subscription, { payment_link_expires_at: null });
        } catch (error: unknown) {
            logger.warn(`[SubscriptionExpiration] No se pudo invalidar el link de pago de la suscripción ${subscription.subscription_id}: ${describeGatewayError(error)}`);
        }
    }
    if (expired > 0) logger.info(`[SubscriptionExpiration] ${expired} link(s) de pago vencido(s) cancelado(s) en MercadoPago`);
    return expired;
};

/**
 * Quita la vigencia a las suscripciones vencidas y avisa al dueño: las canceladas que terminaron
 * se cierran en MercadoPago; las de MercadoPago sin cobro tras `chargeWindowHours` quedan suspendidas.
 */
export const expireSubscriptions = async (chargeWindowHours: number): Promise<number> => {
    const now = new Date();
    const chargeLimit = new Date(now.getTime() - chargeWindowHours * HOUR_MS);
    const endedCanceled = await SaaSSubscriptionRepository.findCanceledEnded(now);
    const unpaid = await SaaSSubscriptionRepository.findUnpaidEnded(chargeLimit);
    const expired = await SaaSSubscriptionRepository.expireEffectiveSubscriptions(chargeLimit, now);

    for (const subscription of endedCanceled) {
        await closeOnGateway(subscription);
        await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_ENDED, subscription);
    }
    for (const subscription of unpaid) {
        await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_SUSPENDED, subscription);
    }
    if (expired > 0) logger.info(`[SubscriptionExpiration] ${expired} suscripción(es) vencida(s), ${unpaid.length} suspendida(s) por falta de pago`);
    return expired;
};
