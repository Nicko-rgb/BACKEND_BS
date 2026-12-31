/**
 * Cliente de MercadoPago de la plataforma (cobra las suscripciones) y conexión OAuth
 * de las cuentas de las sucursales (cobran sus reservas, ver MercadoPagoCredential).
 */
import { MercadoPagoConfig, OAuth, Payment, PaymentRefund, PreApproval } from 'mercadopago';
import { readErrorProp } from '../shared/errors/errorUtils';

const client = new MercadoPagoConfig({
    accessToken: process.env.MP_ACCESS_TOKEN as string,
    options: { timeout: 10000 }
});

// PreApproval con config propia por petición: timeout y Device ID del pagador (X-Meli-Session-Id).
const preApprovalRequest = ({ timeout = 10000, deviceId = null }: { timeout?: number; deviceId?: string | null }) => new PreApproval(new MercadoPagoConfig({
    accessToken: process.env.MP_ACCESS_TOKEN as string,
    options: { timeout, ...(deviceId && { meliSessionId: deviceId }) },
}));

// Pagos con el access token de la cuenta conectada a una sucursal (cobro de reservas).
const sellerPayments = (accessToken: string) => new Payment(new MercadoPagoConfig({ accessToken, options: { timeout: 20000 } }));

// Reembolsos con el access token de la cuenta conectada a una sucursal.
const sellerRefunds = (accessToken: string) => new PaymentRefund(new MercadoPagoConfig({ accessToken, options: { timeout: 20000 } }));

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
const updatePreapprovalCard = async (preapprovalId: string, cardToken: string, deviceId: string | null) => (
    preApprovalRequest({ deviceId }).update({ id: preapprovalId, body: { card_token_id: cardToken } })
);

// Cancela la suscripción en MercadoPago de forma definitiva (no se puede reanudar).
const cancelPreapproval = async (preapprovalId: string) => new PreApproval(client).update({ id: preapprovalId, body: { status: 'cancelled' } });

const OAUTH_CALLBACK_PATH = '/company/payments/mercadopago/callback';
const getOAuthRedirectUri = () => `${(process.env.FRONT_ADMIN_BOOKING as string).replace(/\/+$/, '')}${OAUTH_CALLBACK_PATH}`;

export interface MpOAuthTokens {
    access_token: string;
    refresh_token: string;
    public_key: string;
    user_id: number;
    expires_in: number;
}

// Titular de una cuenta de MercadoPago.
export interface MpAccount {
    first_name?: string;
    last_name?: string;
    nickname?: string;
    email?: string;
    country_id: string;
}

// Rechazo de /oauth/token; `code` es el código de MercadoPago (invalid_grant, invalid_client...).
export class MpOAuthError extends Error {
    constructor(status: number, readonly code: string) {
        super(`MercadoPago /oauth/token respondió ${status} (${code})`);
        this.name = 'MpOAuthError';
    }
}

// URL donde el dueño de la cuenta autoriza a la aplicación.
const getOAuthAuthorizationUrl = (state: string): string => new OAuth(client).getAuthorizationURL({
    options: { client_id: process.env.MP_OAUTH_CLIENT_ID, redirect_uri: getOAuthRedirectUri(), state },
});

const requestOAuthToken = async (params: Record<string, string>): Promise<MpOAuthTokens> => {
    const response = await fetch('https://api.mercadopago.com/oauth/token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
            client_id: process.env.MP_OAUTH_CLIENT_ID,
            client_secret: process.env.MP_OAUTH_CLIENT_SECRET,
            ...params,
        }),
        signal: AbortSignal.timeout(10000),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
        throw new MpOAuthError(response.status, String(readErrorProp(body, 'error') ?? readErrorProp(body, 'code') ?? 'unknown'));
    }

    const tokens = body as Partial<MpOAuthTokens> | null;
    if (!tokens?.access_token || !tokens.refresh_token || !tokens.public_key || !tokens.user_id || !tokens.expires_in) {
        throw new MpOAuthError(response.status, 'incomplete_response');
    }
    return tokens as MpOAuthTokens;
};

// Canjea el código de autorización por los tokens de la cuenta (de prueba en sandbox).
const exchangeOAuthCode = async (code: string) => requestOAuthToken({
    grant_type: 'authorization_code',
    code,
    redirect_uri: getOAuthRedirectUri(),
    ...(isSandbox && { test_token: 'true' }),
});

// Renueva los tokens de una cuenta; el refresh token usado deja de servir.
const refreshOAuthToken = async (refreshToken: string) => requestOAuthToken({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
});

// Datos del titular de la cuenta dueña del access token.
const getOAuthAccount = async (accessToken: string): Promise<MpAccount> => {
    const response = await fetch('https://api.mercadopago.com/users/me', {
        headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`MercadoPago /users/me respondió ${response.status}`);

    const account = await response.json() as Partial<MpAccount> | null;
    if (!account?.country_id) throw new Error('MercadoPago /users/me no devolvió el país de la cuenta');
    return account as MpAccount;
};

export {
    client, Payment, PreApproval, preApprovalRequest, sellerPayments, sellerRefunds, isSandbox, getAuthorizedPayment, searchAuthorizedPayments, getPaymentDetails,
    pausePreapproval, resumePreapproval, updatePreapprovalCard, cancelPreapproval,
    getOAuthAuthorizationUrl, exchangeOAuthCode, refreshOAuthToken, getOAuthAccount,
};
