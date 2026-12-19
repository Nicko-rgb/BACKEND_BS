// Eventos de notificación del sistema — cada uno ya sabe su canal y su plantilla (ver
// service/emailEvents.config.ts, o el análogo de WhatsApp a futuro). Un evento nuevo se
// agrega acá con su interface de payload, y una entrada en el config de su canal.
export const NotificationEvents = {
    COMPANY_WELCOME: 'COMPANY_WELCOME',
    COMPANY_ACTIVATED: 'COMPANY_ACTIVATED',
    COMPANY_DELETED: 'COMPANY_DELETED',
    FORGOT_PASSWORD: 'FORGOT_PASSWORD',
    PASSWORD_CHANGED: 'PASSWORD_CHANGED',
    SUBSCRIPTION_CANCELED: 'SUBSCRIPTION_CANCELED',
    SUBSCRIPTION_ENDED: 'SUBSCRIPTION_ENDED',
    SUBSCRIPTION_REACTIVATED: 'SUBSCRIPTION_REACTIVATED',
    SUBSCRIPTION_CARD_UPDATED: 'SUBSCRIPTION_CARD_UPDATED',
    SUBSCRIPTION_PAYMENT_FAILED: 'SUBSCRIPTION_PAYMENT_FAILED',
    SUBSCRIPTION_SUSPENDED: 'SUBSCRIPTION_SUSPENDED',
    SUBSCRIPTION_PAYMENT_RECOVERED: 'SUBSCRIPTION_PAYMENT_RECOVERED',
    SUBSCRIPTION_PAYMENT_REVERSED: 'SUBSCRIPTION_PAYMENT_REVERSED',
    SUBSCRIPTION_PAYMENT_LINK: 'SUBSCRIPTION_PAYMENT_LINK',
    MERCADO_PAGO_RECONNECT: 'MERCADO_PAGO_RECONNECT',
    MERCADO_PAGO_CONNECTED: 'MERCADO_PAGO_CONNECTED',
    MERCADO_PAGO_DISCONNECTED: 'MERCADO_PAGO_DISCONNECTED',
} as const;

export type NotificationEvent = typeof NotificationEvents[keyof typeof NotificationEvents];

// Datos del dueño y la empresa para los avisos de alta y activación.
export interface CompanyNoticePayload {
    ownerId: number;
    ownerEmail: string;
    ownerName: string;
    companyId: number;
    companyName: string;
    planName: string;
    tenantId: string;
    createdBy: number;
}

// Aviso de empresa eliminada; isTenant cuando se eliminó el grupo completo.
export interface CompanyDeletedPayload extends Omit<CompanyNoticePayload, 'planName'> {
    planName: string | null;
    isTenant: boolean;
}

// Bienvenida al dueño; paymentUrl solo cuando el pago queda pendiente por link.
export interface CompanyWelcomePayload extends CompanyNoticePayload {
    paymentUrl: string | null;
    expiresInDays: number;
}

// Enlace de recuperación de contraseña — resetUrl lleva el token en claro, nunca se persiste ni se loguea.
export interface ForgotPasswordPayload {
    email: string;
    name: string;
    resetUrl: string;
    expiresInMinutes: number;
}

// Aviso posterior al cambio de contraseña — para que el dueño detecte un acceso que no hizo.
export interface PasswordChangedPayload {
    email: string;
    name: string;
    loginUrl: string;
}

// Aviso al dueño sobre su suscripción (cancelación, fin, reactivación, cobros); periodEnd ya formateada.
export interface SubscriptionNoticePayload {
    ownerId: number;
    ownerEmail: string;
    ownerName: string;
    companyId: number;
    companyName: string;
    planName: string;
    periodEnd: string;
    tenantId: string;
    createdBy: number;
}

// Aviso de cambio de tarjeta de la suscripción — cardLabel nunca lleva más que marca y últimos 4 dígitos.
export interface SubscriptionCardUpdatedPayload extends SubscriptionNoticePayload {
    cardLabel: string;
}

// Aviso de pago reembolsado o con contracargo — `access` indica si el dueño perdió el acceso.
export interface SubscriptionPaymentReversedPayload extends SubscriptionNoticePayload {
    amount: string;
    isChargeback: boolean;
    access: 'KEPT' | 'SUSPENDED' | 'ENDED';
}

// Link de pago de una suscripción pendiente (reenvío o plan adquirido desde el panel).
export interface SubscriptionPaymentLinkPayload extends SubscriptionNoticePayload {
    paymentUrl: string;
    expiresInDays: number;
}

// Cuenta de Mercado Pago desconectada por perder la autorización o vencer — branchNames son las sucursales afectadas.
export interface MercadoPagoReconnectPayload {
    ownerId: number;
    ownerEmail: string;
    ownerName: string;
    companyId: number;
    companyName: string;
    branchNames: string[];
    tenantId: string;
    createdBy: number;
}

// Cuenta de Mercado Pago conectada o desconectada de una sucursal — changedBy es quien hizo el cambio.
export interface MercadoPagoAccountPayload {
    ownerId: number;
    ownerEmail: string;
    ownerName: string;
    companyId: number;
    companyName: string;
    branchName: string;
    accountName: string;
    accountEmail: string | null;
    changedBy: string;
    changedAt: Date;
    tenantId: string;
    createdBy: number;
}

// Payload de cada evento — uno nuevo agrega su interface arriba y una entrada acá.
export interface NotificationPayloads {
    [NotificationEvents.COMPANY_WELCOME]: CompanyWelcomePayload;
    [NotificationEvents.COMPANY_ACTIVATED]: CompanyNoticePayload;
    [NotificationEvents.COMPANY_DELETED]: CompanyDeletedPayload;
    [NotificationEvents.FORGOT_PASSWORD]: ForgotPasswordPayload;
    [NotificationEvents.PASSWORD_CHANGED]: PasswordChangedPayload;
    [NotificationEvents.SUBSCRIPTION_CANCELED]: SubscriptionNoticePayload;
    [NotificationEvents.SUBSCRIPTION_ENDED]: SubscriptionNoticePayload;
    [NotificationEvents.SUBSCRIPTION_REACTIVATED]: SubscriptionNoticePayload;
    [NotificationEvents.SUBSCRIPTION_CARD_UPDATED]: SubscriptionCardUpdatedPayload;
    [NotificationEvents.SUBSCRIPTION_PAYMENT_FAILED]: SubscriptionNoticePayload;
    [NotificationEvents.SUBSCRIPTION_SUSPENDED]: SubscriptionNoticePayload;
    [NotificationEvents.SUBSCRIPTION_PAYMENT_RECOVERED]: SubscriptionNoticePayload;
    [NotificationEvents.SUBSCRIPTION_PAYMENT_REVERSED]: SubscriptionPaymentReversedPayload;
    [NotificationEvents.SUBSCRIPTION_PAYMENT_LINK]: SubscriptionPaymentLinkPayload;
    [NotificationEvents.MERCADO_PAGO_RECONNECT]: MercadoPagoReconnectPayload;
    [NotificationEvents.MERCADO_PAGO_CONNECTED]: MercadoPagoAccountPayload;
    [NotificationEvents.MERCADO_PAGO_DISCONNECTED]: MercadoPagoAccountPayload;
}
