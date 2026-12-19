import type { PaymentType } from '../../system/database/models';

export const isCashType = (type: PaymentType) => type.code.trim().toUpperCase() === 'CASH' || type.category === 'efectivo';

export const isMercadoPagoType = (type: PaymentType) => type.provider?.trim().toLowerCase() === 'mercado pago';
