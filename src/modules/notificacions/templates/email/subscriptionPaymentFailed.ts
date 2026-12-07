import { base } from './base';

export interface SubscriptionPaymentFailedData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    adminPanelUrl: string;
}

// Aviso de cobro de renovación rechazado: MercadoPago reintenta y el acceso se suspende si no se concreta.
export const subscriptionPaymentFailedTemplate = ({ ownerName, companyName, planName, periodEnd, adminPanelUrl }: SubscriptionPaymentFailedData): string => base({
    title: 'No pudimos cobrar tu suscripción',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            No pudimos cobrar la renovación de <strong>${companyName}</strong> en Booking Sport.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            El cobro del plan <strong>${planName}</strong> del <strong>${periodEnd}</strong> fue rechazado y MercadoPago
            volverá a intentarlo. Si el pago no se concreta, tu acceso a Booking Sport se suspenderá.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Revisa que tu tarjeta tenga fondos o actualízala desde <strong>Facturación</strong> en el panel.
        </p>
        <div style="text-align:center;margin:28px 0;">
            <a href="${adminPanelUrl}"
               style="background:#2c9d75;color:#ffffff;padding:13px 28px;text-decoration:none;
                      border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
                Ir al panel
            </a>
        </div>
    `,
});
