import type { InferAttributes } from 'sequelize';
import { companyWelcomeTemplate } from '../templates/email/companyWelcome';
import { companyActivatedTemplate } from '../templates/email/companyActivated';
import { companyDeletedTemplate } from '../templates/email/companyDeleted';
import { forgotPasswordTemplate } from '../templates/email/forgotPassword';
import { passwordChangedTemplate } from '../templates/email/passwordChanged';
import { subscriptionCanceledTemplate } from '../templates/email/subscriptionCanceled';
import { subscriptionEndedTemplate } from '../templates/email/subscriptionEnded';
import { subscriptionReactivatedTemplate } from '../templates/email/subscriptionReactivated';
import { subscriptionCardUpdatedTemplate } from '../templates/email/subscriptionCardUpdated';
import { subscriptionPaymentFailedTemplate } from '../templates/email/subscriptionPaymentFailed';
import { subscriptionSuspendedTemplate } from '../templates/email/subscriptionSuspended';
import { subscriptionPaymentRecoveredTemplate } from '../templates/email/subscriptionPaymentRecovered';
import { subscriptionPaymentReversedTemplate } from '../templates/email/subscriptionPaymentReversed';
import { subscriptionPaymentLinkTemplate } from '../templates/email/subscriptionPaymentLink';
import { mercadoPagoReconnectTemplate } from '../templates/email/mercadoPagoReconnect';
import { mercadoPagoAccountTemplate } from '../templates/email/mercadoPagoAccount';
import { NotificationEvents } from '../constants/notificationEvents';
import type { NotificationEvent, NotificationPayloads } from '../constants/notificationEvents';
import type { Notification } from '../database/models';

type NotificationTypeDb = InferAttributes<Notification>['notification_type'];
type RelatedEntityTypeDb = InferAttributes<Notification>['related_entity_type'];

const adminPanelUrl = () => process.env.FRONT_ADMIN_BOOKING || 'http://localhost:3000';
const supportUrl = () => `${adminPanelUrl()}/soporte`;

export interface EmailEventConfig<P> {
    channel: 'EMAIL';
    notificationType: NotificationTypeDb;
    relatedEntityType: RelatedEntityTypeDb;
    to: (payload: P) => string;
    subject: (payload: P) => string;
    html: (payload: P) => string;
    actionUrl: (payload: P) => string | null;
    actionText: (payload: P) => string | null;
    // Sin dbFields el envío no se registra en Notification
    dbFields?: (payload: P) => { clientId: number; companyId: number | null; tenantId: string | null; createdBy: number };
}

/**
 * Config de los eventos que se mandan por email — canal, plantilla y destinatario de cada
 * uno. Un evento nuevo de este canal agrega su entrada acá, nunca en notification.service.ts.
 * `Partial`: no todos los NotificationEvents son necesariamente de email (los de WhatsApp
 * viven en su propio mapa, en whatsappEvents.config.ts).
 */
export const EMAIL_EVENT_CONFIG: Partial<{ [E in NotificationEvent]: EmailEventConfig<NotificationPayloads[E]> }> = {
    [NotificationEvents.COMPANY_WELCOME]: {
        channel: 'EMAIL',
        notificationType: 'WELCOME',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `¡Bienvenido a Booking Sport Plataforma! Tu empresa ${p.companyName} fue registrada`,
        html: (p) => companyWelcomeTemplate({ ...p, adminPanelUrl: adminPanelUrl(), supportUrl: supportUrl() }),
        actionUrl: (p) => p.paymentUrl ?? adminPanelUrl(),
        actionText: (p) => (p.paymentUrl ? 'Activar mi empresa' : 'Ir al panel'),
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.COMPANY_ACTIVATED]: {
        channel: 'EMAIL',
        notificationType: 'COMPANY_ACTIVATED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Tu empresa ${p.companyName} ya está activa en Booking Sport`,
        html: (p) => companyActivatedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.COMPANY_DELETED]: {
        channel: 'EMAIL',
        notificationType: 'COMPANY_DELETED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Tu empresa ${p.companyName} fue eliminada de Booking Sport Plataforma`,
        html: (p) => companyDeletedTemplate({ ...p, adminPanelUrl: adminPanelUrl(), supportUrl: supportUrl() }),
        actionUrl: (p) => (p.isTenant ? null : adminPanelUrl()),
        actionText: (p) => (p.isTenant ? null : 'Ir al panel'),
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.FORGOT_PASSWORD]: {
        channel: 'EMAIL',
        notificationType: 'PASSWORD_RESET',
        relatedEntityType: 'USER',
        to: (p) => p.email,
        subject: () => 'Recupera tu contraseña de Booking Sport',
        html: (p) => forgotPasswordTemplate({ name: p.name, resetUrl: p.resetUrl, expiresInMinutes: p.expiresInMinutes }),
        actionUrl: () => null,
        actionText: () => null,
    },
    [NotificationEvents.PASSWORD_CHANGED]: {
        channel: 'EMAIL',
        notificationType: 'PASSWORD_RESET',
        relatedEntityType: 'USER',
        to: (p) => p.email,
        subject: () => 'Tu contraseña de Booking Sport fue cambiada',
        html: (p) => passwordChangedTemplate({ name: p.name, loginUrl: p.loginUrl }),
        actionUrl: () => null,
        actionText: () => null,
    },
    [NotificationEvents.SUBSCRIPTION_CANCELED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_CANCELED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Cancelaste tu plan en Booking Sport: podrás usarlo hasta el ${p.periodEnd}`,
        html: (p) => subscriptionCanceledTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_ENDED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_ENDED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Tu plan ${p.planName} en Booking Sport fue cancelado`,
        html: (p) => subscriptionEndedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_REACTIVATED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_REACTIVATED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Reactivaste tu suscripción en Booking Sport: el cobro automático continúa el ${p.periodEnd}`,
        html: (p) => subscriptionReactivatedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_CARD_UPDATED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_CARD_UPDATED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: () => `Actualizaste la tarjeta de tu suscripción en Booking Sport`,
        html: (p) => subscriptionCardUpdatedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_PAYMENT_FAILED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_PAYMENT_FAILED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: () => 'No pudimos cobrar tu suscripción de Booking Sport',
        html: (p) => subscriptionPaymentFailedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_SUSPENDED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_SUSPENDED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: () => 'Tu acceso a Booking Sport fue suspendido por falta de pago',
        html: (p) => subscriptionSuspendedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_PAYMENT_RECOVERED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_PAYMENT_RECOVERED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: () => 'Recibimos tu pago: volviste a tener acceso a Booking Sport',
        html: (p) => subscriptionPaymentRecoveredTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_PAYMENT_REVERSED]: {
        channel: 'EMAIL',
        notificationType: 'SUBSCRIPTION_PAYMENT_REVERSED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => p.isChargeback
            ? 'Tu banco revirtió un pago de tu suscripción en Booking Sport'
            : 'Reembolsamos un pago de tu suscripción en Booking Sport',
        html: (p) => subscriptionPaymentReversedTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.SUBSCRIPTION_PAYMENT_LINK]: {
        channel: 'EMAIL',
        notificationType: 'PENDING_PAYMENT',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Completa el pago de tu plan ${p.planName} en Booking Sport`,
        html: (p) => subscriptionPaymentLinkTemplate({ ...p, supportUrl: supportUrl() }),
        actionUrl: (p) => p.paymentUrl,
        actionText: () => 'Pagar mi plan',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.MERCADO_PAGO_RECONNECT]: {
        channel: 'EMAIL',
        notificationType: 'MERCADO_PAGO_RECONNECT',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Tu cuenta de Mercado Pago se desconectó de ${p.companyName}`,
        html: (p) => mercadoPagoReconnectTemplate({ ...p, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.MERCADO_PAGO_CONNECTED]: {
        channel: 'EMAIL',
        notificationType: 'MERCADO_PAGO_CONNECTED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Mercado Pago conectado en ${p.branchName}`,
        html: (p) => mercadoPagoAccountTemplate({ ...p, isConnected: true, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
    [NotificationEvents.MERCADO_PAGO_DISCONNECTED]: {
        channel: 'EMAIL',
        notificationType: 'MERCADO_PAGO_DISCONNECTED',
        relatedEntityType: 'COMPANY',
        to: (p) => p.ownerEmail,
        subject: (p) => `Mercado Pago desconectado en ${p.branchName}`,
        html: (p) => mercadoPagoAccountTemplate({ ...p, isConnected: false, adminPanelUrl: adminPanelUrl() }),
        actionUrl: () => adminPanelUrl(),
        actionText: () => 'Ir al panel',
        dbFields: (p) => ({ clientId: p.ownerId, companyId: p.companyId, tenantId: p.tenantId, createdBy: p.createdBy }),
    },
};
