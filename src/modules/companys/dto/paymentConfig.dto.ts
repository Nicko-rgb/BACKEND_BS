import { toMediaDto } from '../../system/dto/media.dto';
import { maskEmail } from '../utils/maskEmail';
import type { MercadoPagoCredential } from '../database/models';

// Cuenta de Mercado Pago conectada: titular, quién la conectó y cuándo.
const toMercadoPagoAccountDto = (credential: MercadoPagoCredential) => {
    const connectedBy = credential.updater ?? credential.creator;
    return {
        id: credential.mp_user_id,
        name: credential.mp_account_name,
        email: maskEmail(credential.mp_account_email),
        connectedBy: connectedBy ? `${connectedBy.first_name} ${connectedBy.last_name}` : null,
        connectedAt: credential.connected_at,
    };
};

// Estado de la conexión de Mercado Pago — nunca expone los tokens.
export const toMercadoPagoStatusDto = (credential: MercadoPagoCredential | null, connected: boolean) => ({
    connected,
    needsReconnect: Boolean(credential) && !connected,
    environment: credential?.environment ?? null,
    account: credential ? toMercadoPagoAccountDto(credential) : null,
});

export const toManualPaymentAccountDto = (account: import('../database/models').PaymentAccount) => ({
    paymentTypeId: account.payment_type_id,
    account_name: account.account_name,
    account_number: account.account_number,
    account_alias: account.account_alias,
    qr_url: account.qr_url,
    qr: account.qr ? toMediaDto(account.qr) : null,
    bank_name: account.bank_name,
    isActive: account.is_active,
});
