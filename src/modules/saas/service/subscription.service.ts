import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertEntityAccess, assertTenantAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../../shared/errors/CustomErrors';
import { PreApproval, client as mpClient, cancelPreapproval, pausePreapproval, resumePreapproval, updatePreapprovalCard } from '../../../config/mercadopago';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { markCanceled, markReactivated, notifySubscriptionNotice } from './subscriptionLifecycle.service';
import logger from '../../../config/logger';
import { readErrorProp, toErrorMessage } from '../../../shared/errors/errorUtils';
import { syncSubscription } from './saasWebhook.service';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { PaginationQuery } from '../../../shared/types/pagination';
import type { SaaSSubscription } from '../database/models';
import type { UpdateCardInput } from '../interfaces/subscription.interface';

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
        logger.warn(`[SubscriptionService] MercadoPago falló al ${action} la suscripción ${subscriptionId}`, { error: readErrorProp(error, 'message') ?? toErrorMessage(error) });
        if (isGatewayRejection(error)) throw new BadRequestError(rejectedMessage);
        throw new ServiceUnavailableError('MercadoPago no respondió. Intenta de nuevo en unos segundos.');
    }
};

/**
 * Cancela la suscripción activa o con pago atrasado del tenant: pausa los cobros en MercadoPago
 * y sigue vigente hasta fin de período, cuando el job la cancela definitivamente.
 */
export const cancelSubscription = async (tenantId: string, user: AuthenticatedUser) => {
    const subscription = await findOwnedSubscription(tenantId, user);

    const isCancelable = ['ACTIVE', 'PAST_DUE'].includes(subscription.status) && !subscription.cancel_at_period_end;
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
 * se hacen con la tarjeta del token, sin cobrar nada ahora.
 */
export const updatePaymentCard = async (tenantId: string, data: UpdateCardInput, user: AuthenticatedUser) => {
    const subscription = await findOwnedSubscription(tenantId, user);

    if (!['ACTIVE', 'PAST_DUE'].includes(subscription.status)) {
        throw new ConflictError('Solo puedes actualizar la tarjeta de una suscripción activa.');
    }
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) throw new BadRequestError('La suscripción no está vinculada a MercadoPago.');

    const subscriptionId = Number(subscription.subscription_id);
    const preapproval = await callGateway('actualizar la tarjeta de', subscriptionId,
        () => updatePreapprovalCard(preapprovalId, data.cardToken),
        'MercadoPago rechazó la tarjeta. Revisa los datos o usa otra tarjeta.')();

    await SaaSSubscriptionRepository.update(subscription, {
        gateway_card_brand: preapproval.payment_method_id ? String(preapproval.payment_method_id) : data.paymentMethodId,
        gateway_card_type: data.paymentTypeId,
        gateway_card_last_four: data.lastFour,
    });
    logger.info(`[SubscriptionService] Suscripción ${subscriptionId}: tarjeta actualizada en MercadoPago`);
};

// Cancela en MercadoPago el cobro pausado de una suscripción que terminó; si falla queda pausado, sin cobros.
const closeOnGateway = async (subscription: SaaSSubscription) => {
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) return;
    try {
        await cancelPreapproval(preapprovalId);
        logger.info(`[SubscriptionExpiration] Suscripción ${subscription.subscription_id} terminada — pausa pasada a cancelada en MercadoPago`);
    } catch (error: unknown) {
        logger.warn(`[SubscriptionExpiration] No se pudo cancelar en MercadoPago la suscripción ${subscription.subscription_id}; queda pausada, sin cobros`, { error: toErrorMessage(error) });
    }
};

// Quita la vigencia a las suscripciones vencidas; las canceladas que terminaron se cierran en MercadoPago y se avisa al dueño.
export const expireSubscriptions = async (graceDays: number): Promise<number> => {
    const endedCanceled = await SaaSSubscriptionRepository.findCanceledEnded();
    const expired = await SaaSSubscriptionRepository.expireEffectiveSubscriptions(graceDays);

    for (const subscription of endedCanceled) {
        await closeOnGateway(subscription);
        await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_ENDED, subscription);
    }
    if (expired > 0) logger.info(`[SubscriptionExpiration] ${expired} suscripción(es) vencida(s)`);
    return expired;
};
