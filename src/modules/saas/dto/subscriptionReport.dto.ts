import type { SaaSInvoice } from '../database/models';

// Cobro del reporte de plataforma, con empresa titular y montos de la pasarela.
export const toReportChargeDto = (charge: SaaSInvoice) => {
    const amount = Number(charge.amount);
    const fee = charge.status === 'PAID' ? Number(charge.gateway_fee) : 0;
    return {
        publicId: charge.public_id,
        paidAt: charge.paid_at,
        companyName: charge.company?.name ?? '',
        countryName: charge.company?.country?.country ?? '',
        planName: charge.plan_name,
        billingPeriod: charge.billing_period,
        type: charge.type,
        status: charge.status,
        amount,
        fee,
        net: charge.status === 'PAID' ? amount - fee : 0,
        currency: charge.currency,
        periodStart: charge.period_start,
        periodEnd: charge.period_end,
    };
};
