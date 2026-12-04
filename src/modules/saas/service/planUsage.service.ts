import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as PlanUsageRepository from '../repository/planUsage.repository';
import * as UserCompanyRepository from '../../users/repository/userCompany.repository';
import { assertTenantAccess, findAccessibleEntityIds, isEntityAccessible } from '../../../shared/utils/accessScope';
import { NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';

/**
 * Suscripción del tenant (vigente o no) con el consumo de cada empresa y sucursal.
 * Solo incluye las empresas y sucursales a las que el usuario tiene acceso.
 */
export const getTenantPlanUsage = async (tenantId: string, user: AuthenticatedUser) => {
    assertTenantAccess(user, tenantId);

    const found = await SaaSSubscriptionRepository.findByTenantId(tenantId);
    if (!found) throw new NotFoundError('La empresa no tiene un plan asociado.');
    const { subscription, primaryCompany } = found;

    const companies = await PlanUsageRepository.findCompaniesBySubscriptionId(subscription.subscription_id);
    const companyIds = companies.map((company) => Number(company.companyId));
    const [accessibleIds, branches, userCounts] = await Promise.all([
        findAccessibleEntityIds(user),
        PlanUsageRepository.findBranchUsageByCompanyIds(companyIds),
        UserCompanyRepository.countUsersByRootIds(companyIds),
    ]);

    const companyUsage = companies.flatMap((company) => {
        const companyId = Number(company.companyId);
        const allBranches = branches.filter((branch) => Number(branch.companyId) === companyId);
        const hasCompany = isEntityAccessible(accessibleIds, companyId);
        const visibleBranches = hasCompany
            ? allBranches
            : allBranches.filter((branch) => isEntityAccessible(accessibleIds, Number(branch.branchId)));
        if (!hasCompany && visibleBranches.length === 0) return [];

        return [{ ...company, users: userCounts.get(companyId) ?? 0, subsidiaries: allBranches.length, branches: visibleBranches }];
    });

    return { subscription, primaryCompany, companiesCount: companies.length, companyUsage };
};
