/**
 * Contratos del ciclo de vida de una suscripción SaaS.
 */

export const SUBSCRIPTION_STATUSES = [
    'PENDING',
    'ACTIVE',
    'PAST_DUE',
    'CANCELED',
    'INCOMPLETE',
] as const;

export type SubscriptionStatus = typeof SUBSCRIPTION_STATUSES[number];

// Tarjeta nueva de la suscripción, tokenizada por el Brick de MercadoPago.
export interface PurchasePlanInput {
    planPublicId: string;
    billingPeriod: 'monthly' | 'yearly';
}

export interface PaymentCardInput {
    cardToken: string;
    paymentMethodId: string;
    paymentTypeId: string | null;
    lastFour: string;
    deviceId: string | null;
}
