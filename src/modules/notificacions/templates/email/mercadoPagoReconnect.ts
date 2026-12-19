import { base } from './base';

export interface MercadoPagoReconnectData {
    ownerName: string;
    companyName: string;
    branchNames: string[];
    adminPanelUrl: string;
}

// Aviso de cuenta de Mercado Pago desconectada: las sucursales no cobran en línea hasta volver a conectarla.
export const mercadoPagoReconnectTemplate = ({ ownerName, companyName, branchNames, adminPanelUrl }: MercadoPagoReconnectData): string => base({
    title: 'Tu cuenta de Mercado Pago se desconectó',
    content: `
        <h2 style="margin:0 0 6px;font-size:20px;color:#2c9d75;">Hola, ${ownerName}</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#1a202c;font-weight:600;">
            La cuenta de Mercado Pago de <strong>${companyName}</strong> se desconectó de Booking Sport.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Esto ocurre cuando se retira el permiso desde Mercado Pago o la conexión vence.
            Estas sucursales no podrán cobrar con Mercado Pago hasta que conectes una cuenta:
            <strong>${branchNames.join(', ')}</strong>.
        </p>
        <p style="margin:0 0 20px;font-size:15px;color:#475569;line-height:1.6;">
            Entra al panel, abre <strong>Configuración de pagos</strong>, elige la sucursal y pulsa <strong>Conectar</strong>.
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
