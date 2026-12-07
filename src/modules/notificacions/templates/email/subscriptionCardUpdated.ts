import { base } from './base';

export interface SubscriptionCardUpdatedData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    cardLabel: string;
    adminPanelUrl: string;
}

// Aviso de cambio de tarjeta: los próximos cobros de la suscripción se hacen con la nueva.
export const subscriptionCardUpdatedTemplate = ({ ownerName, companyName, planName, periodEnd, cardLabel, adminPanelUrl }: SubscriptionCardUpdatedData): string => base({
    title: 'Actualizaste tu Tarjeta',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Actualizaste la tarjeta de la suscripción <strong>${planName}</strong> de <strong>${companyName}</strong>.
        </p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin:0 0 20px;">
            <p style="margin:0;font-size:15px;color:#1a202c;font-weight:600;">${cardLabel}</p>
        </div>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            No se te cobró nada ahora. El próximo cobro automático, el <strong>${periodEnd}</strong>, se hará con esta tarjeta.
        </p>
        <div style="text-align:center;margin:28px 0;">
            <a href="${adminPanelUrl}"
               style="background:#2c9d75;color:#ffffff;padding:13px 28px;text-decoration:none;
                      border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
                Ir al panel
            </a>
        </div>
        <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:16px 20px;">
            <p style="margin:0;font-size:13px;color:#9a3412;">
                ¿No fuiste tú? Ingresa al panel y revisa quién tiene acceso a tu cuenta.
            </p>
        </div>
    `,
});
