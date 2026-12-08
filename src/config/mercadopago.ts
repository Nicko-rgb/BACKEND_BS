/**
 * Cliente global de MercadoPago (fallback cuando una sucursal no tiene
 * credenciales propias conectadas — ver MercadoPagoCredential).
 */
import { MercadoPagoConfig, Payment, PreApproval } from 'mercadopago';

const client = new MercadoPagoConfig({
    accessToken: process.env.MP_ACCESS_TOKEN as string,
    options: { timeout: 10000 }
});

// Credenciales de prueba: el pagador debe ser un comprador de prueba (MP_TEST_PAYER_EMAIL).
const isSandbox = process.env.MP_ENV === 'sandbox';

// Cobro recurrente de una suscripción — el SDK no trae cliente para /authorized_payments.
const getAuthorizedPayment = async (id: string): Promise<MpAuthorizedPayment | null> => {
    const response = await fetch(`https://api.mercadopago.com/authorized_payments/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
        signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`MercadoPago /authorized_payments respondió ${response.status}`);
    return response.json() as Promise<MpAuthorizedPayment>;
};

// Cobros de una suscripción (los más recientes de MercadoPago; alcanza para reconciliar).
const searchAuthorizedPayments = async (preapprovalId: string): Promise<MpAuthorizedPayment[]> => {
    const response = await fetch(`https://api.mercadopago.com/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}`, {
        headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`MercadoPago /authorized_payments/search respondió ${response.status}`);
    const body = await response.json() as { results?: MpAuthorizedPayment[] };
    return body.results ?? [];
};

export interface MpPaymentCard {
    brand: string | null;
    type: string | null;
    lastFour: string | null;
}

export interface MpPaymentDetails {
    card: MpPaymentCard;
    fee: number;
}

// Tarjeta del pago y comisión que MercadoPago le descontó al cobrador.
const getPaymentDetails = async (paymentId: string): Promise<MpPaymentDetails> => {
    const payment = await new Payment(client).get({ id: paymentId });
    const fee = (payment.fee_details ?? [])
        .filter((detail) => detail.fee_payer === 'collector')
        .reduce((total, detail) => total + Number(detail.amount ?? 0), 0);
    return {
        card: {
            brand: payment.payment_method_id ?? null,
            type: payment.payment_type_id ?? null,
            lastFour: payment.card?.last_four_digits ?? null,
        },
        fee: Math.round(fee * 100) / 100,
    };
};

export interface MpAuthorizedPayment {
    id: number;
    preapproval_id: string;
    status: string;
    transaction_amount: number | string;
    currency_id: string;
    debit_date?: string | null;
    date_created?: string | null;
    payment?: { id: number; status: string; status_detail?: string } | null;
}

// Detiene los cobros de la suscripción; se puede reanudar.
const pausePreapproval = async (preapprovalId: string) => new PreApproval(client).update({ id: preapprovalId, body: { status: 'paused' } });

// Reanuda los cobros de una suscripción pausada en sus mismas fechas.
const resumePreapproval = async (preapprovalId: string) => new PreApproval(client).update({ id: preapprovalId, body: { status: 'authorized' } });

// Cambia la tarjeta de la suscripción: los próximos cobros se hacen con la del token.
const updatePreapprovalCard = async (preapprovalId: string, cardToken: string) => new PreApproval(client).update({ id: preapprovalId, body: { card_token_id: cardToken } });

// Cancela la suscripción en MercadoPago de forma definitiva (no se puede reanudar).
const cancelPreapproval = async (preapprovalId: string) => new PreApproval(client).update({ id: preapprovalId, body: { status: 'cancelled' } });

export {
    client, Payment, PreApproval, isSandbox, getAuthorizedPayment, searchAuthorizedPayments, getPaymentDetails,
    pausePreapproval, resumePreapproval, updatePreapprovalCard, cancelPreapproval,
};
