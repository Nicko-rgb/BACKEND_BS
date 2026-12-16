import { base, supportContact } from './base';

export interface CompanyWelcomeData {
    ownerName: string;
    companyName: string;
    planName: string;
    adminPanelUrl: string;
    paymentUrl: string | null;
    expiresInDays: number;
    supportUrl: string;
}

const button = (href: string, text: string, solid: boolean) => `
    <a href="${href}"
       style="background:${solid ? '#2c9d75' : '#ffffff'};color:${solid ? '#ffffff' : '#2c9d75'};border:2px solid #2c9d75;
              padding:11px 26px;text-decoration:none;border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
        ${text}
    </a>`;

// Bienvenida al dueño con acceso al panel; con paymentUrl pide completar el pago, sin él avisa que se está confirmando.
export const companyWelcomeTemplate = ({ ownerName, companyName, planName, adminPanelUrl, paymentUrl, expiresInDays, supportUrl }: CompanyWelcomeData): string => base({
    title: '¡Bienvenido a Booking Sport!',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">¡Hola, ${ownerName}!</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Tu empresa <strong>${companyName}</strong> fue registrada con el plan <strong>${planName}</strong>.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Ya puedes ingresar al panel con tu correo y tu contraseña. En <strong>Facturación</strong>
            verás el estado de tu suscripción.
        </p>
        ${paymentUrl ? `
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Para activar tu empresa, autoriza el cobro de tu suscripción: el primer pago se realiza
            al autorizarlo y se renueva automáticamente.
        </p>
        <div style="text-align:center;margin:28px 0 8px;">${button(paymentUrl, 'Activar mi empresa', true)}</div>
        <p style="margin:0 0 20px;font-size:13px;color:#64748b;text-align:center;">
            Este link vence en ${expiresInDays === 1 ? '1 día' : `${expiresInDays} días`}.
        </p>
        <div style="text-align:center;margin:0 0 28px;">${button(adminPanelUrl, 'Ir al panel', false)}</div>
        ` : `
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px 20px;margin:0 0 20px;">
            <p style="margin:0;font-size:13px;color:#166534;">
                💳 Recibimos tu pago y lo estamos confirmando con MercadoPago. Tu empresa se activará en unos minutos.
            </p>
        </div>
        <div style="text-align:center;margin:28px 0;">${button(adminPanelUrl, 'Ir al panel', true)}</div>
        `}
        ${supportContact(supportUrl)}
    `,
});
