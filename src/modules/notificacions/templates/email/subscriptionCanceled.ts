import { base } from './base';

export interface SubscriptionCanceledData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    adminPanelUrl: string;
}

// Confirmación de cancelación: el plan sigue vigente hasta el fin del período pagado.
export const subscriptionCanceledTemplate = ({ ownerName, companyName, planName, periodEnd, adminPanelUrl }: SubscriptionCanceledData): string => base({
    title: 'Cancelaste tu Suscripción',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Cancelaste el plan <strong>${planName}</strong> de <strong>${companyName}</strong>.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Ya no se te hará ningún cobro automático. Puedes seguir usando tu plan con normalidad
            hasta el <strong>${periodEnd}</strong>; después de esa fecha tu empresa quedará inhabilitada.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            ¿Cambiaste de opinión? Puedes reactivar tu suscripción desde Facturación antes de esa fecha, sin ningún cobro adicional.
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
