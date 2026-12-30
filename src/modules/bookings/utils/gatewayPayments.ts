import type { PaymentResponse } from 'mercadopago/dist/clients/payment/commonTypes';
import type { GatewayOutcome, GatewayStatus } from '../interfaces/checkout.interface';

export const GATEWAY = 'MERCADOPAGO';
export const IN_PROCESS_MESSAGE = 'Tu pago está en proceso. Te avisaremos cuando Mercado Pago lo confirme';

// Campos que se leen de un pago de Mercado Pago, venga de crear, consultar o buscar.
type GatewayPayment = Pick<PaymentResponse, 'status' | 'status_detail' | 'fee_details' | 'payment_method_id'> & { id?: number | string };

const STATUS: Record<string, GatewayStatus> = {
    approved: 'PAID',
    rejected: 'FAILED',
    cancelled: 'FAILED',
    in_process: 'IN_PROCESS',
    pending: 'IN_PROCESS',
    authorized: 'IN_PROCESS',
};

const REJECTION_MESSAGES: Record<string, string> = {
    cc_rejected_insufficient_amount: 'La tarjeta no tiene fondos suficientes',
    cc_rejected_bad_filled_security_code: 'El código de seguridad es incorrecto',
    cc_rejected_bad_filled_date: 'La fecha de vencimiento es incorrecta',
    cc_rejected_bad_filled_card_number: 'El número de tarjeta es incorrecto',
    cc_rejected_bad_filled_other: 'Revisa los datos de la tarjeta',
    cc_rejected_call_for_authorize: 'Debes autorizar el pago con tu banco',
    cc_rejected_card_disabled: 'La tarjeta no está activa; llama a tu banco para activarla',
    cc_rejected_duplicated_payment: 'Ya hiciste un pago por ese monto; si necesitas pagar otra vez usa otro medio',
    cc_rejected_high_risk: 'El pago fue rechazado por seguridad; prueba con otro medio de pago',
    cc_rejected_max_attempts: 'Llegaste al límite de intentos; prueba con otro medio de pago',
};

// Mensaje para el cliente según el status_detail de Mercado Pago.
export const rejectionMessage = (detail: string | null) =>
    `${(detail && REJECTION_MESSAGES[detail]) || 'El pago fue rechazado'}. Intenta de nuevo o elige otro método`;

// Pago de Mercado Pago → resultado del cobro; reembolsos y contracargos no cambian un cobro en proceso.
export const toGatewayOutcome = (payment: GatewayPayment): GatewayOutcome => ({
    status: STATUS[payment.status ?? ''] ?? 'IN_PROCESS',
    gatewayPaymentId: payment.id ? String(payment.id) : null,
    detail: payment.status_detail ?? null,
    fee: (payment.fee_details ?? []).reduce((sum, item) => sum + Number(item.amount ?? 0), 0).toFixed(2),
    response: { id: payment.id, status: payment.status, status_detail: payment.status_detail, payment_method_id: payment.payment_method_id },
});

export const failedOutcome = (detail: string | null): GatewayOutcome => ({ status: 'FAILED', gatewayPaymentId: null, detail, fee: '0.00', response: null });

export const inProcessOutcome: GatewayOutcome = { status: 'IN_PROCESS', gatewayPaymentId: null, detail: null, fee: '0.00', response: null };
