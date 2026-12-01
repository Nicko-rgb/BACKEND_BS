import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import * as UserRepository from '../../users/repository/user.repository';
import * as SpaceRepository from '../../companys/repository/space.repository';
import * as PlanUsageRepository from '../repository/planUsage.repository';
import { isUnlimitedLimit } from '../utils/planLimits';
import { assertEntityAccess, findAccessibleEntityIds, isEntityAccessible } from '../../../shared/utils/accessScope';
import { ConflictError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { CompanyPlanSummary, PlanLimitField, PlanFeature } from '../interfaces/plan.interface';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { Transaction } from 'sequelize';

export const lockCompanies = async (companyIds: number[], transaction: Transaction): Promise<void> => {
    for (const companyId of [...new Set(companyIds)].sort((left, right) => left - right)) {
        const company = await CompanyRepository.lockById(companyId, transaction);
        if (!company) throw new NotFoundError('Empresa no encontrada');
    }
};

const LIMIT_LABELS: Record<PlanLimitField, string> = {
    maxSubsidiaries: 'sucursales',
    maxSpaces: 'espacios',
    maxUsers: 'usuarios',
    maxInvoicesMonthly: 'facturas por mes',
};

// Plan/suscripción activa de una empresa raíz — reusa el mismo join que ya arma el listado de
// companys (saasSubscription.repository.ts::findPlanByCompanyId), no se resuelve de nuevo acá.
export const getActivePlanForCompany = async (companyId: number, transaction?: Transaction): Promise<CompanyPlanSummary | null> => {
    const plan = await SaaSSubscriptionRepository.findPlanByCompanyId(companyId, transaction);
    if (plan && !plan.isEffective) {
        throw new ConflictError('La suscripción de esta empresa no está vigente.');
    }
    return plan;
};

export const assertPlanFeature = async (companyId: number, feature: PlanFeature, transaction?: Transaction): Promise<CompanyPlanSummary> => {
    const plan = await getActivePlanForCompany(companyId, transaction);
    if (!plan) throw new NotFoundError('La empresa no tiene un plan asociado.');
    if (!plan[feature]) throw new ConflictError(feature === 'allowsMultiCompany'
        ? 'El plan de esta empresa no permite crear empresas hermanas.'
        : 'El plan de esta empresa no incluye esta característica.');
    return plan;
};

/**
 * Corta con ConflictError si `currentCount` ya alcanzó o superó el límite del plan activo de
 * la empresa para `field` — un paso más en la misma cadena de validaciones que ya hace cada
 * Service de alta (plan activo, documento único, país activo, etc.), reusado acá para no
 * repetir "traer el plan y comparar" en cada lugar que registra algo limitado por plan
 * (sucursales, espacios, usuarios; facturas cuando tengan alta).
 */
export const assertPlanLimit = async (companyId: number, field: PlanLimitField, currentCount: number, transaction: Transaction): Promise<void> => {
    const plan = await getActivePlanForCompany(companyId, transaction);
    if (!plan) throw new NotFoundError('La empresa no tiene un plan activo.');

    const limit = plan[field];
    if (isUnlimitedLimit(limit)) return;
    if (currentCount >= limit) {
        throw new ConflictError(`Esta empresa alcanzó el límite de ${LIMIT_LABELS[field]} de su plan (${plan.planName}: ${limit}).`);
    }
};

// Cupo de usuarios del plan: cuenta los usuarios que pertenecen al tenant, dueño incluido.
export const assertTenantUserLimit = async (tenantId: string, transaction: Transaction): Promise<void> => {
    const rootIds = await CompanyRepository.findRootIdsByTenantId(tenantId, transaction);
    if (rootIds.length === 0) throw new NotFoundError('Empresa no encontrada');
    await lockCompanies(rootIds, transaction);
    const users = await UserRepository.countByTenantId(tenantId, transaction);
    await assertPlanLimit(rootIds[0], 'maxUsers', users, transaction);
};

/**
 * Plan de una empresa raíz, su empresa primaria (la titular de la suscripción, puede ser ella misma)
 * y lo que ya consume de cada límite, con los mismos conteos que valida assertPlanLimit.
 */
export const getPlanUsage = async (companyPublicId: string, user: AuthenticatedUser) => {
    const root = await CompanyRepository.findByPublicId(companyPublicId);
    if (!root) throw new NotFoundError('Empresa no encontrada');
    const companyId = Number(root.company_id);

    await assertEntityAccess(user, companyId);

    const plan = await getActivePlanForCompany(companyId);
    if (!plan) throw new NotFoundError('La empresa no tiene un plan activo.');

    const primaryCompany = await SaaSSubscriptionRepository.findPrimaryCompany(plan.subscriptionId);
    const sucursalIds = await CompanyRepository.findSucursalIdsByParentIds([companyId]);
    const users = await UserRepository.countByTenantId(root.tenant_id);
    const spaces = await SpaceRepository.countBySucursalIds(sucursalIds);

    return { plan, primaryCompany, usage: { subsidiaries: sucursalIds.length, users, spaces, invoicesMonthly: 0 } };
};

export const getPlanUsageOverview = async (companyPublicId: string, user: AuthenticatedUser) => {
    const company = await CompanyRepository.findRootIdentityByPublicId(companyPublicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');
    await assertEntityAccess(user, Number(company.company_id));

    const subscription = await SaaSSubscriptionRepository.findByCompanyId(Number(company.company_id));
    if (!subscription?.plan) throw new NotFoundError('La empresa no tiene un plan asociado.');

    const [primaryCompany, companies, users] = await Promise.all([
        SaaSSubscriptionRepository.findPrimaryCompany(subscription.subscription_id),
        PlanUsageRepository.findCompaniesBySubscriptionId(subscription.subscription_id),
        UserRepository.countByTenantId(company.tenant_id),
    ]);
    const accessibleIds = await findAccessibleEntityIds(user);
    const visibleCompanies = companies.filter((item) => isEntityAccessible(accessibleIds, Number(item.companyId)));
    const branches = await PlanUsageRepository.findBranchUsageByCompanyIds(visibleCompanies.map((item) => Number(item.companyId)));
    const companyUsage = visibleCompanies.map((item) => ({
        ...item,
        branches: branches.filter((branch) => Number(branch.companyId) === Number(item.companyId)),
    }));

    return { company, subscription, primaryCompany, companiesCount: companies.length, users, companyUsage };
};
