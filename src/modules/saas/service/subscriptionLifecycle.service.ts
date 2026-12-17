import sequelize from '../../../config/db';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { notify } from '../../notificacions/service/notification.service';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { formatPaymentCard } from '../utils/paymentCard';
import { cancelPreapproval } from '../../../config/mercadopago';
import { PAYMENT_LINK_DAYS } from './saasCheckout.service';
import logger from '../../../config/logger';
import { toErrorMessage } from '../../../shared/errors/errorUtils';
import type { SaaSSubscription } from '../database/models';
import type { CompanyNoticePayload, SubscriptionPaymentReversedPayload } from '../../notificacions/constants/notificationEvents';
import type { Company } from '../../companys/database/models';
import type { User } from '../../users/database/models';

interface CompanyNoticeSource {
    company: Company;
    owner: User;
    planName: string;
    createdBy: number;
}

const companyNotice = ({ company, owner, planName, createdBy }: CompanyNoticeSource): CompanyNoticePayload => ({
    ownerId: Number(owner.user_id),
    ownerEmail: owner.email ?? '',
    ownerName: `${owner.first_name} ${owner.last_name}`,
    companyId: Number(company.company_id),
    companyName: company.name,
    planName,
    tenantId: company.tenant_id,
    createdBy,
});

// Bienvenida al dueño con acceso al panel; con paymentUrl incluye el link para completar el pago.
export const notifyCompanyWelcome = (source: CompanyNoticeSource, paymentUrl: string | null = null) => (
    notify(NotificationEvents.COMPANY_WELCOME, '[Company Welcome]', { ...companyNotice(source), paymentUrl, expiresInDays: PAYMENT_LINK_DAYS })
);

// Aviso al dueño de que su empresa quedó activa.
export const notifyCompanyActivated = (source: CompanyNoticeSource) => (
    notify(NotificationEvents.COMPANY_ACTIVATED, '[Company Activated]', companyNotice(source))
);

// Aviso al dueño de que se eliminó su empresa; con isTenant, el grupo completo y su suscripción.
export const notifyCompanyDeleted = (source: CompanyNoticeSource, isTenant: boolean) => (
    notify(NotificationEvents.COMPANY_DELETED, '[Company Deleted]', { ...companyNotice(source), planName: source.planName || null, isTenant })
);

type SubscriptionNoticeEvent = typeof NotificationEvents.SUBSCRIPTION_CANCELED
    | typeof NotificationEvents.SUBSCRIPTION_ENDED
    | typeof NotificationEvents.SUBSCRIPTION_REACTIVATED
    | typeof NotificationEvents.SUBSCRIPTION_PAYMENT_FAILED
    | typeof NotificationEvents.SUBSCRIPTION_SUSPENDED
    | typeof NotificationEvents.SUBSCRIPTION_PAYMENT_RECOVERED;

const NOTICE_SOURCES: Record<SubscriptionNoticeEvent, string> = {
    SUBSCRIPTION_CANCELED: '[Subscription Cancelled]',
    SUBSCRIPTION_ENDED: '[Subscription Ended]',
    SUBSCRIPTION_REACTIVATED: '[Subscription Reactivated]',
    SUBSCRIPTION_PAYMENT_FAILED: '[Subscription Payment Failed]',
    SUBSCRIPTION_SUSPENDED: '[Subscription Suspended]',
    SUBSCRIPTION_PAYMENT_RECOVERED: '[Subscription Payment Recovered]',
};

const formatLongDate = (date: Date | null) => date
    ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(date)
    : 'el fin del período';

// Datos del dueño y la empresa titular para los avisos de la suscripción.
export const buildNoticePayload = async (subscription: SaaSSubscription) => {
    const company = await SaaSSubscriptionRepository.findPrimaryCompany(Number(subscription.subscription_id));
    const owner = company ? (await CompanyRepository.findOwnerByTenantId(company.tenant_id))?.owner : null;
    if (!company || !owner) return null;

    return {
        ownerId: Number(owner.user_id),
        ownerEmail: owner.email ?? '',
        ownerName: `${owner.first_name} ${owner.last_name}`,
        companyId: company.company_id,
        companyName: company.name,
        planName: subscription.plan?.name ?? '',
        periodEnd: formatLongDate(subscription.current_period_end),
        tenantId: company.tenant_id,
        createdBy: owner.user_id,
    };
};

// Avisa al dueño del tenant sobre su suscripción.
export const notifySubscriptionNotice = async (event: SubscriptionNoticeEvent, subscription: SaaSSubscription): Promise<void> => {
    const payload = await buildNoticePayload(subscription);
    if (payload) await notify(event, NOTICE_SOURCES[event], payload);
};

// Avisa al dueño que cambió la tarjeta de la suscripción.
export const notifyCardUpdated = async (subscription: SaaSSubscription): Promise<void> => {
    const payload = await buildNoticePayload(subscription);
    if (!payload) return;
    const cardLabel = formatPaymentCard(subscription.gateway_card_brand, subscription.gateway_card_type, subscription.gateway_card_last_four);
    await notify(NotificationEvents.SUBSCRIPTION_CARD_UPDATED, '[Subscription Card Updated]', { ...payload, cardLabel });
};

const DAY_MS = 24 * 60 * 60 * 1000;

export type SubscriptionNotice = NonNullable<Awaited<ReturnType<typeof buildNoticePayload>>>;

// Envía al dueño el link de pago de su suscripción pendiente, con los días que le quedan.
export const notifyPaymentLink = async (notice: SubscriptionNotice, paymentUrl: string, expiresAt: Date | null): Promise<boolean> => {
    const expiresInDays = expiresAt ? Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / DAY_MS)) : PAYMENT_LINK_DAYS;
    return notify(NotificationEvents.SUBSCRIPTION_PAYMENT_LINK, '[Subscription Payment Link]', { ...notice, paymentUrl, expiresInDays });
};

// Avisa al dueño que un pago de la suscripción se reembolsó o se revirtió por contracargo.
export const notifyPaymentReversed = async (
    subscription: SaaSSubscription,
    reversal: Pick<SubscriptionPaymentReversedPayload, 'amount' | 'isChargeback' | 'access'>,
): Promise<void> => {
    const payload = await buildNoticePayload(subscription);
    if (payload) await notify(NotificationEvents.SUBSCRIPTION_PAYMENT_REVERSED, '[Subscription Payment Reversed]', { ...payload, ...reversal });
};

/**
 * Pasa la suscripción a CANCELED (vigente hasta fin de período) y avisa al dueño.
 * `cancelOnGateway` corre dentro del bloqueo: si falla no se cancela nada. Devuelve false si ya estaba cancelada.
 */
export const markCanceled = async (subscription: SaaSSubscription, cancelOnGateway?: () => Promise<unknown>): Promise<boolean> => {
    const canceled = await sequelize.transaction(async (transaction) => {
        const locked = await SaaSSubscriptionRepository.lockById(Number(subscription.subscription_id), transaction);
        if (!locked || !['ACTIVE', 'PAST_DUE'].includes(locked.status)) return false;

        await SaaSSubscriptionRepository.update(locked, { status: 'CANCELED', cancel_at_period_end: true }, transaction);
        await cancelOnGateway?.();
        return true;
    });

    if (canceled) await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_CANCELED, subscription);
    return canceled;
};

/**
 * Devuelve a ACTIVE una suscripción cancelada que sigue vigente y avisa al dueño. `resumeOnGateway`
 * corre dentro del bloqueo: si falla no se reactiva nada. Devuelve false si ya no estaba cancelada.
 */
export const markReactivated = async (subscription: SaaSSubscription, resumeOnGateway?: () => Promise<unknown>): Promise<boolean> => {
    const reactivated = await sequelize.transaction(async (transaction) => {
        const locked = await SaaSSubscriptionRepository.lockById(Number(subscription.subscription_id), transaction);
        if (!locked || locked.status !== 'CANCELED' || !locked.is_effective) return false;

        await SaaSSubscriptionRepository.update(locked, { status: 'ACTIVE', cancel_at_period_end: false }, transaction);
        await resumeOnGateway?.();
        return true;
    });

    if (reactivated) await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_REACTIVATED, subscription);
    return reactivated;
};

// Cancela en MercadoPago la suscripción que terminó; si falla queda pausada, sin cobros.
export const closeOnGateway = async (subscription: SaaSSubscription) => {
    const preapprovalId = subscription.gateway_subscription_id;
    if (!preapprovalId) return;
    try {
        await cancelPreapproval(preapprovalId);
        logger.info(`[Subscription] Suscripción ${subscription.subscription_id} terminada — cancelada en MercadoPago`);
    } catch (error: unknown) {
        logger.warn(`[Subscription] No se pudo cancelar en MercadoPago la suscripción ${subscription.subscription_id}; queda pausada, sin cobros`, { error: toErrorMessage(error) });
    }
};
