import { base } from './base';

export interface SubscriptionPaymentRecoveredData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    adminPanelUrl: string;
}

// Aviso de pago atrasado recibido: la suscripción vuelve a estar activa.
export const subscriptionPaymentRecoveredTemplate = ({ ownerName, companyName, planName, periodEnd, adminPanelUrl }: SubscriptionPaymentRecoveredData): string => base({
    title: 'Recibimos tu pago',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Recibimos tu pago: <strong>${companyName}</strong> volvió a tener acceso completo a Booking Sport.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Tu plan <strong>${planName}</strong> está activo y el próximo cobro automático será el <strong>${periodEnd}</strong>.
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
