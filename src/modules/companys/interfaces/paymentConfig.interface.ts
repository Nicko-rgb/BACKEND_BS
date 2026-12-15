// Contratos de Configuración de pagos.

export interface ConnectMercadoPagoInput {
    code: string;
    state: string;
}

// Contenido encriptado del `state` de OAuth.
export interface MercadoPagoOAuthState {
    purpose: string;
    sucursalPublicId: string;
    userId: string;
    expiresAt: number;
}

export interface ManualPaymentAccountInput {
    account_name: string;
    account_number: string;
    account_alias?: string | null;
    remove_qr?: boolean;
    bank_name?: string | null;
}
