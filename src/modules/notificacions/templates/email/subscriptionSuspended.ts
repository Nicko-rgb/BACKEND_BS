import { base } from './base';

export interface SubscriptionSuspendedData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    adminPanelUrl: string;
}

// Aviso de acceso suspendido por falta de pago: se restablece solo si MercadoPago logra cobrar.
export const subscriptionSuspendedTemplate = ({ ownerName, companyName, planName, periodEnd, adminPanelUrl }: SubscriptionSuspendedData): string => base({
    title: 'Tu acceso fue suspendido',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Suspendimos el acceso de <strong>${companyName}</strong> a Booking Sport por falta de pago.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            No logramos cobrar la renovación del plan <strong>${planName}</strong>, que vencía el <strong>${periodEnd}</strong>.
            Tus datos se conservan: apenas MercadoPago logre cobrar, tu acceso se restablecerá automáticamente.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Para acelerarlo, actualiza tu tarjeta desde <strong>Facturación</strong> en el panel.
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
