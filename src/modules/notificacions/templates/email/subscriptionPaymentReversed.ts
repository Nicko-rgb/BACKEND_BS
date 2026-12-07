import { base } from './base';

export interface SubscriptionPaymentReversedData {
    ownerName: string;
    companyName: string;
    planName: string;
    periodEnd: string;
    amount: string;
    isChargeback: boolean;
    access: 'KEPT' | 'SUSPENDED' | 'ENDED';
    adminPanelUrl: string;
}

const paragraph = (text: string) => `<p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">${text}</p>`;

// Aviso de pago reembolsado o revertido por contracargo, y cómo queda el acceso del tenant.
export const subscriptionPaymentReversedTemplate = ({
    ownerName, companyName, planName, periodEnd, amount, isChargeback, access, adminPanelUrl,
}: SubscriptionPaymentReversedData): string => base({
    title: isChargeback ? 'Se revirtió un pago' : 'Reembolsamos un pago',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            ${isChargeback
                ? `Tu banco revirtió el pago de <strong>${amount}</strong> del plan <strong>${planName}</strong> por un contracargo.`
                : `Reembolsamos el pago de <strong>${amount}</strong> del plan <strong>${planName}</strong> a tu medio de pago.`}
        </p>
        ${isChargeback ? '' : paragraph('El tiempo en que el dinero se refleje en tu cuenta depende de tu banco.')}
        ${access === 'SUSPENDED' ? paragraph(`Como ese pago cubría tu período actual, suspendimos el acceso de <strong>${companyName}</strong> a Booking Sport. Tus datos se conservan y el acceso se restablecerá con el próximo cobro automático, el <strong>${periodEnd}</strong>.`) : ''}
        ${access === 'ENDED' ? paragraph(`Como ese pago cubría tu período actual y tu suscripción estaba cancelada, el acceso de <strong>${companyName}</strong> a Booking Sport terminó.`) : ''}
        ${access === 'KEPT' ? paragraph(`El acceso de <strong>${companyName}</strong> a Booking Sport no cambia.`) : ''}
        <div style="text-align:center;margin:28px 0;">
            <a href="${adminPanelUrl}"
               style="background:#2c9d75;color:#ffffff;padding:13px 28px;text-decoration:none;
                      border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
                Ir al panel
            </a>
        </div>
    `,
});
