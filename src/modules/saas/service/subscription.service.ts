import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertEntityAccess, assertTenantAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import { cancelPreapproval } from '../../../config/mercadopago';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { markCanceled, notifySubscriptionNotice } from './subscriptionLifecycle.service';
import logger from '../../../config/logger';
import { syncSubscription } from './saasWebhook.service';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { PaginationQuery } from '../../../shared/types/pagination';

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

/**
 * Cancela el plan del tenant: solo su dueño, y solo una suscripción activa o con pago atrasado.
 * Detiene los cobros en MercadoPago; el plan sigue vigente hasta fin de período.
 */
export const cancelSubscription = async (tenantId: string, user: AuthenticatedUser) => {
    const ownerUserId = await CompanyRepository.findOwnerUserIdByTenantId(tenantId);
    if (ownerUserId === null || Number(ownerUserId) !== Number(user.user_id)) {
        throw new ForbiddenError('Solo el dueño de la empresa puede cancelar el plan.');
    }

    const found = await SaaSSubscriptionRepository.findByTenantId(tenantId);
    if (!found) throw new NotFoundError('La empresa no tiene una suscripción asociada.');
    const { subscription } = found;

    const isCancelable = ['ACTIVE', 'PAST_DUE'].includes(subscription.status) && !subscription.cancel_at_period_end;
    if (!isCancelable) throw new ConflictError('El plan no tiene una suscripción activa para cancelar.');

    const preapprovalId = subscription.gateway_subscription_id;
    const canceled = await markCanceled(subscription, preapprovalId ? () => cancelPreapproval(preapprovalId) : undefined);
    if (!canceled) throw new ConflictError('El plan ya fue cancelado.');

    return { periodEnd: subscription.current_period_end };
};

// Quita la vigencia a las suscripciones vencidas y avisa a los dueños de los planes cancelados que terminaron.
export const expireSubscriptions = async (graceDays: number): Promise<number> => {
    const endedCanceled = await SaaSSubscriptionRepository.findCanceledEnded();
    const expired = await SaaSSubscriptionRepository.expireEffectiveSubscriptions(graceDays);

    for (const subscription of endedCanceled) {
        await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_ENDED, subscription);
    }
    if (expired > 0) logger.info(`[SubscriptionExpiration] ${expired} suscripción(es) vencida(s)`);
    return expired;
};
