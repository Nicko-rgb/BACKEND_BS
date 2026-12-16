import type { Company } from '../../companys/database/models';
import type { SaaSPlan, SaaSSubscription } from '../database/models';

export const toCheckoutDto = ({ company, subscription, plan }: { company: Company; subscription: SaaSSubscription; plan: SaaSPlan }) => ({
    companyPublicId: company.public_id,
    companyName: company.name,
    planName: plan.name,
    billingPeriod: subscription.billing_period,
    status: subscription.status,
});
