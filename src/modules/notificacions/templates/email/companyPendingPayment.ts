import { base, supportContact } from './base';

export interface CompanyPendingPaymentData {
    ownerName: string;
    companyName: string;
    planName: string;
    paymentUrl: string;
    expiresInDays: number;
    supportUrl: string;
}

// Email al dueño con el link de MercadoPago para autorizar la suscripción de su empresa.
export const companyPendingPaymentTemplate = ({ ownerName, companyName, planName, paymentUrl, expiresInDays, supportUrl }: CompanyPendingPaymentData): string => base({
    title: 'Activa tu empresa en Booking Sport',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">¡Hola, ${ownerName}!</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Tu empresa <strong>${companyName}</strong> fue registrada con el plan <strong>${planName}</strong>.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Ya podés ingresar al panel con tu cuenta. Para activar tu empresa, autorizá el cobro
            de tu suscripción: el primer pago se realiza al autorizarlo y se renueva automáticamente.
        </p>
        <div style="text-align:center;margin:28px 0;">
            <a href="${paymentUrl}"
               style="background:#2c9d75;color:#ffffff;padding:13px 28px;text-decoration:none;
                      border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
                Activar mi empresa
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
