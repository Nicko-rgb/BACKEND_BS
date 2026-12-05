import type { CompanyUsageCounts, TenantPlanUsage } from '../interfaces/planUsage.interface';
import type { SaaSPlan } from '../database/models';
import { toSubscriptionDto } from './subscription.dto';

// Uso de un límite — `max` en null cuando el plan lo tiene ilimitado.
const toLimitUsage = (used: number, max: number | null) => ({ used, max });

const toCompaniesUsage = (plan: SaaSPlan, used: number) => toLimitUsage(used, plan.allows_multi_company ? null : 1);

const toCompanyUsageDto = (plan: SaaSPlan, company: CompanyUsageCounts) => ({
    publicId: company.publicId,
    isPrimary: company.isPrimary,
    users: toLimitUsage(company.users, plan.max_users),
    subsidiaries: toLimitUsage(company.subsidiaries, plan.max_subsidiaries),
    branches: company.branches.map((branch) => ({
        publicId: branch.publicId,
        spaces: toLimitUsage(branch.spaces, plan.max_spaces),
        invoicesMonthly: { used: null, max: plan.max_invoices_monthly },
    })),
});

export const toPlanUsageDto = ({ subscription, companiesCount, companyUsage }: TenantPlanUsage) => {
    const plan = subscription.plan!;
    return {
        subscription: {
            planName: plan.name,
            planCode: plan.code,
            status: subscription.status,
            isEffective: subscription.is_effective === true,
            billingPeriod: subscription.billing_period,
            currentPeriodStart: subscription.current_period_start,
            currentPeriodEnd: subscription.current_period_end,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
        },
        features: { notificationsTier: plan.notifications_tier, advancedReports: plan.has_advanced_reports },
        companies: toCompaniesUsage(plan, companiesCount),
        companyUsage: companyUsage.map((company) => toCompanyUsageDto(plan, company)),
    };
};

export const toPlanUsageOverviewDto = ({ subscription, primaryCompany, companiesCount, companyUsage, isOwner }: TenantPlanUsage & { isOwner: boolean }) => {
    const plan = subscription.plan!;
    return {
        company: { publicId: primaryCompany.public_id, name: primaryCompany.name },
        subscription: toSubscriptionDto(subscription, primaryCompany),
        companies: toCompaniesUsage(plan, companiesCount),
        companyUsage: companyUsage.map((company) => {
            const usage = toCompanyUsageDto(plan, company);
            return {
                ...usage,
                name: company.name,
                branches: usage.branches.map((branch, index) => ({ ...branch, name: company.branches[index].name })),
            };
        }),
        isOwner,
        invoicesTrackingAvailable: false,
        updatedAt: new Date().toISOString(),
    };
};
