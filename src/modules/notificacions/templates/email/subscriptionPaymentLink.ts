import { base, supportContact } from './base';

export interface SubscriptionPaymentLinkData {
    ownerName: string;
    companyName: string;
    planName: string;
    paymentUrl: string;
    expiresInDays: number;
    supportUrl: string;
}

// Link de pago de MercadoPago para activar la suscripción del tenant.
export const subscriptionPaymentLinkTemplate = ({ ownerName, companyName, planName, paymentUrl, expiresInDays, supportUrl }: SubscriptionPaymentLinkData): string => base({
    title: 'Completa el pago de tu plan',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Este es tu link de pago del plan <strong>${planName}</strong> para <strong>${companyName}</strong>.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            El primer pago se realiza al autorizarlo y se renueva automáticamente. Apenas se confirme,
            tu suscripción quedará activa en Booking Sport.
        </p>
        <div style="text-align:center;margin:28px 0;">
            <a href="${paymentUrl}"
               style="background:#2c9d75;color:#ffffff;padding:13px 28px;text-decoration:none;
                      border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
                Pagar mi plan
            </a>
        </div>
        <p style="margin:0 0 20px;font-size:13px;color:#64748b;text-align:center;">
            Este link vence en ${expiresInDays === 1 ? '1 día' : `${expiresInDays} días`}.
        </p>
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px 20px;margin-top:8px;">
            <p style="margin:0;font-size:13px;color:#166534;">
                💳 Vas a cargar tu tarjeta directo en la página de MercadoPago — nunca pasa por Booking Sport.
            </p>
        </div>
        ${supportContact(supportUrl)}
    `,
});
