import type { SaaSSubscription } from '../database/models';
import type { Company } from '../../companys/database/models';

export interface PlanUsageCompanyRecord {
    companyId: number;
    publicId: string;
    name: string;
    isPrimary: boolean;
}

export interface PlanUsageBranchRecord {
    companyId: number;
    branchId: number;
    publicId: string;
    name: string;
    spaces: number;
}

export interface CompanyUsageCounts extends PlanUsageCompanyRecord {
    users: number;
    // Total de sucursales de la empresa, incluidas las que el usuario no ve.
    subsidiaries: number;
    branches: PlanUsageBranchRecord[];
}

export interface TenantPlanUsage {
    subscription: SaaSSubscription;
    primaryCompany: Company;
    companiesCount: number;
    companyUsage: CompanyUsageCounts[];
}
