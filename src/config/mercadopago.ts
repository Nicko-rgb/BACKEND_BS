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

// Cancela la suscripción en MercadoPago: no se generan más cobros (no se puede reactivar).
const cancelPreapproval = async (preapprovalId: string) => new PreApproval(client).update({ id: preapprovalId, body: { status: 'cancelled' } });

export { client, Payment, PreApproval, isSandbox, getAuthorizedPayment, searchAuthorizedPayments, cancelPreapproval };
