import sequelize from '../../../config/db';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { notify } from '../../notificacions/service/notification.service';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import type { SaaSSubscription } from '../database/models';

type SubscriptionNoticeEvent = typeof NotificationEvents.SUBSCRIPTION_CANCELED | typeof NotificationEvents.SUBSCRIPTION_ENDED;

const formatLongDate = (date: Date | null) => date
    ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(date)
    : 'el fin del período';

// Avisa al dueño del tenant sobre su plan.
export const notifySubscriptionNotice = async (event: SubscriptionNoticeEvent, subscription: SaaSSubscription): Promise<void> => {
    const company = await SaaSSubscriptionRepository.findPrimaryCompany(Number(subscription.subscription_id));
    const owner = company ? (await CompanyRepository.findOwnerByTenantId(company.tenant_id))?.owner : null;
    if (!company || !owner) return;

    await notify(event, '[Subscription]', {
        ownerId: Number(owner.user_id),
        ownerEmail: owner.email ?? '',
        ownerName: `${owner.first_name} ${owner.last_name}`,
        companyId: company.company_id,
        companyName: company.name,
        planName: subscription.plan?.name ?? '',
        periodEnd: formatLongDate(subscription.current_period_end),
        tenantId: company.tenant_id,
        createdBy: owner.user_id,
    });
};

/**
 * Pasa la suscripción a CANCELED (vigente hasta fin de período) y avisa al dueño.
 * `cancelOnGateway` corre dentro del bloqueo: si falla no se cancela nada. Devuelve false si ya estaba cancelada.
 */
export const markCanceled = async (subscription: SaaSSubscription, cancelOnGateway?: () => Promise<unknown>): Promise<boolean> => {
    const canceled = await sequelize.transaction(async (transaction) => {
        const locked = await SaaSSubscriptionRepository.lockById(Number(subscription.subscription_id), transaction);
        if (!locked || locked.status === 'CANCELED') return false;

        await SaaSSubscriptionRepository.update(locked, { status: 'CANCELED', cancel_at_period_end: true }, transaction);
        await cancelOnGateway?.();
        return true;
    });

    if (canceled) await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_CANCELED, subscription);
    return canceled;
};
