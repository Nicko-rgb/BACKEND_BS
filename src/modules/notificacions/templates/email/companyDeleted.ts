import { base, supportContact } from './base';

export interface CompanyDeletedData {
    ownerName: string;
    companyName: string;
    planName: string | null;
    isTenant: boolean;
    adminPanelUrl: string;
    supportUrl: string;
}

const paragraph = (text: string) => `<p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">${text}</p>`;

// Aviso al dueño de que se eliminó su empresa; con isTenant, el grupo completo y su suscripción.
export const companyDeletedTemplate = ({ ownerName, companyName, planName, isTenant, adminPanelUrl, supportUrl }: CompanyDeletedData): string => base({
    title: 'Tu empresa fue eliminada',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            Eliminamos ${isTenant ? 'tu empresa' : 'la empresa'} <strong>${companyName}</strong> de Booking Sport Plataforma.
        </p>
        ${isTenant ? `
        ${paragraph('También eliminamos sus sucursales, tus otras empresas y los usuarios de tu equipo: nadie podrá volver a ingresar al panel con esas cuentas.')}
        ${planName ? paragraph(`Cancelamos tu suscripción al plan <strong>${planName}</strong> en Mercado Pago: no se te hará ningún cobro más.`) : ''}
        ${paragraph('Si no pediste eliminar tu empresa, contacta a soporte de inmediato.')}
        ` : `
        ${paragraph('También eliminamos sus sucursales. Tu suscripción y tus demás empresas siguen activas.')}
        <div style="text-align:center;margin:28px 0;">
            <a href="${adminPanelUrl}"
               style="background:#2c9d75;color:#ffffff;padding:13px 28px;text-decoration:none;
                      border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">
                Ir al panel
            </a>
        </div>
        `}
        ${supportContact(supportUrl)}
    `,
});
