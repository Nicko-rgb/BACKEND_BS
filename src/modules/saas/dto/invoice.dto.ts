import type { SaaSInvoice } from '../database/models';

// Factura tal como la consume el panel, sin identificadores de la pasarela ni correo del pagador.
export const toInvoiceDto = (invoice: SaaSInvoice) => ({
    publicId: invoice.public_id,
    planName: invoice.plan_name,
    billingPeriod: invoice.billing_period,
    periodStart: invoice.period_start,
    periodEnd: invoice.period_end,
    amount: Number(invoice.amount),
    currency: invoice.currency,
    status: invoice.status,
    type: invoice.type,
    paidAt: invoice.paid_at,
});
