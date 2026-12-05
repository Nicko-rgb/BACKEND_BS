import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertEntityAccess, assertTenantAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import { PreApproval, client as mpClient, cancelPreapproval, pausePreapproval, resumePreapproval } from '../../../config/mercadopago';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { markCanceled, markReactivated, notifySubscriptionNotice } from './subscriptionLifecycle.service';
import logger from '../../../config/logger';
import { toErrorMessage } from '../../../shared/errors/errorUtils';
import { syncSubscription } from './saasWebhook.service';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { PaginationQuery } from '../../../shared/types/pagination';
import type { SaaSSubscription } from '../database/models';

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

/**
 * Cancela la suscripción activa o con pago atrasado del tenant: pausa los cobros en MercadoPago
 * y sigue vigente hasta fin de período, cuando el job la cancela definitivamente.
 */
export const cancelSubscription = async (tenantId: string, user: AuthenticatedUser) => {
    const subscription = await findOwnedSubscription(tenantId, user);

    const isCancelable = ['ACTIVE', 'PAST_DUE'].includes(subscription.status) && !subscription.cancel_at_period_end;
    if (!isCancelable) throw new ConflictError('No tienes una suscripción activa para cancelar.');

    const preapprovalId = subscription.gateway_subscription_id;
    const canceled = await markCanceled(subscription, preapprovalId ? () => pausePreapproval(preapprovalId) : undefined);
    if (!canceled) throw new ConflictError('La suscripción ya fue cancelada.');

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

    const preapprovalId = subscription.gateway_subscription_id;
    if (preapprovalId) {
        const preapproval = await new PreApproval(mpClient).get({ id: preapprovalId });
        if (preapproval.status !== 'paused') {
            throw new ConflictError('Tu suscripción fue cancelada en MercadoPago y ya no se puede reactivar. Podrás suscribirte de nuevo al terminar el período.');
        }
    }

    const reactivated = await markReactivated(subscription, preapprovalId ? () => resumePreapproval(preapprovalId) : undefined);
    if (!reactivated) throw new ConflictError('La suscripción ya fue reactivada.');

    return { periodEnd };
};

// Cancela en MercadoPago el cobro pausado de una suscripción que terminó; si falla queda pausado, sin cobros.
const closeOnGateway = async (subscription: SaaSSubscription) => {
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) return;
    try {
        await cancelPreapproval(preapprovalId);
    } catch (error: unknown) {
        logger.warn(`[SubscriptionExpiration] No se pudo cancelar en MercadoPago la suscripción ${subscription.subscription_id}`, { error: toErrorMessage(error) });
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
