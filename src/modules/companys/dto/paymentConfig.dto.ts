import { toMediaDto } from '../../system/dto/media.dto';
import type { MercadoPagoCredential } from '../database/models';

// Estado de la conexión de Mercado Pago — nunca expone los tokens.
export const toMercadoPagoStatusDto = (credential: MercadoPagoCredential | null, connected: boolean) => ({
    connected,
    needsReconnect: Boolean(credential) && !connected,
    environment: credential?.environment ?? null,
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
