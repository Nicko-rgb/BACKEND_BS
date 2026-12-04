import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertEntityAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, NotFoundError } from '../../../shared/errors/CustomErrors';
import { syncSubscription } from './saasWebhook.service';
import type { AuthenticatedUser } from '../../../shared/types/auth';

/**
 * Estado comercial de la suscripción que cubre a una empresa raíz.
 *
 * A diferencia de `planLimits.service.getPlanUsage` (que solo expone cupos y exige
 * suscripción vigente), acá se devuelve la suscripción en cualquier estado — incluida
 * una vencida o cancelada — porque la vista de suscripción tiene que poder mostrarla.
 * Por eso NO usa `getActivePlanForCompany`.
 *
 * Las mutaciones (cambio de plan, cancelar, reanudar) se suman en este mismo service:
 * es el dueño del ciclo de vida comercial, mientras `planLimits` queda como el dueño
 * de la regla "¿puede crear este recurso?".
 */
export const getSubscription = async (companyPublicId: string, user: AuthenticatedUser) => {
    const root = await CompanyRepository.findByPublicId(companyPublicId);
    if (!root) throw new NotFoundError('Empresa no encontrada');
    const companyId = Number(root.company_id);

    await assertEntityAccess(user, companyId);

    const subscription = await SaaSSubscriptionRepository.findByCompanyId(companyId);
    if (!subscription) throw new NotFoundError('La empresa no tiene una suscripción asociada.');

    const primaryCompany = await SaaSSubscriptionRepository.findPrimaryCompany(subscription.subscription_id);

    return { subscription, primaryCompany };
};

// Vuelve a leer de MercadoPago los cobros y el estado de la suscripción de la empresa.
export const syncWithGateway = async (companyPublicId: string, user: AuthenticatedUser) => {
    const { subscription } = await getSubscription(companyPublicId, user);
    if (!subscription.mp_preapproval_id) throw new BadRequestError('La suscripción no está vinculada a MercadoPago.');

    await syncSubscription(subscription.mp_preapproval_id);
    return getSubscription(companyPublicId, user);
};
