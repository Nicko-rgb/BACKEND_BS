import { base } from './base';

export interface SubscriptionEndedData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    adminPanelUrl: string;
}

// Aviso de plan cancelado al terminar el período: la empresa queda inhabilitada.
export const subscriptionEndedTemplate = ({ ownerName, companyName, planName, periodEnd, adminPanelUrl }: SubscriptionEndedData): string => base({
    title: 'Tu plan fue cancelado',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Tu plan <strong>${planName}</strong> de <strong>${companyName}</strong> fue cancelado.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            El período pagado terminó el <strong>${periodEnd}</strong> y tu empresa quedó inhabilitada.
            Tus datos se conservan: si quieres volver, contrata un plan desde el panel.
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
