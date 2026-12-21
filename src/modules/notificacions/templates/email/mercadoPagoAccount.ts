import { base, escapeHtml } from './base';

export interface MercadoPagoAccountData {
    ownerName: string;
    companyName: string;
    branchName: string;
    accountName: string;
    accountEmail: string | null;
    changedBy: string;
    changedAt: Date;
    isConnected: boolean;
    adminPanelUrl: string;
}

const formatDateTime = (date: Date): string => new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Lima',
}).format(date);

const row = (label: string, value: string): string => `
            <tr>
                <td style="padding:8px 12px 8px 0;font-size:14px;color:#475569;white-space:nowrap;">${label}</td>
                <td style="padding:8px 0;font-size:14px;color:#1a202c;font-weight:600;">${escapeHtml(value)}</td>
            </tr>`;

// Aviso al dueño: una sucursal conectó o desconectó su cuenta de Mercado Pago.
export const mercadoPagoAccountTemplate = ({
    ownerName, companyName, branchName, accountName, accountEmail, changedBy, changedAt, isConnected, adminPanelUrl,
}: MercadoPagoAccountData): string => base({
    title: isConnected ? 'Mercado Pago conectado' : 'Mercado Pago desconectado',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${escapeHtml(ownerName)}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            ${isConnected ? 'Se conectó' : 'Se desconectó'} una cuenta de Mercado Pago en ${escapeHtml(branchName)}.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            ${isConnected
                ? 'El dinero de las reservas de esta sucursal irá a esta cuenta.'
                : 'Esta sucursal no podrá cobrar con Yape ni tarjetas hasta que conecte otra cuenta.'}
        </p>
        <table cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;">
            ${row('Empresa', companyName)}
            ${row('Sucursal', branchName)}
            ${row('Titular', accountName)}
            ${accountEmail ? row('Correo', accountEmail) : ''}
            ${row(isConnected ? 'Conectada por' : 'Desconectada por', changedBy)}
            ${row('Fecha', formatDateTime(changedAt))}
        </table>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Si no reconoces este cambio, revisa la cuenta en <strong>Configuración de pagos</strong>.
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
