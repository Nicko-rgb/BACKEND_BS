import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertEntityAccess, assertTenantAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, NotFoundError } from '../../../shared/errors/CustomErrors';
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
