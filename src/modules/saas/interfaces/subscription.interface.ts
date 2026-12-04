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
