import { QueryTypes } from 'sequelize';
import sequelize from '../../../config/db';
import type { SetupGuideRecord } from '../interfaces/sucursal.interface';

// Condiciones de publicación sobre una sucursal; `id` es la expresión SQL de su company_id.
const operationSql = (id: string) => `EXISTS (
    SELECT 1 FROM dsg_bss_configuration c
    WHERE c.sucursal_id = ${id} AND c.opening_time IS NOT NULL AND c.closing_time IS NOT NULL
)`;
const spaceSql = (id: string) => `EXISTS (SELECT 1 FROM dsg_bss_space sp WHERE sp.sucursal_id = ${id})`;
const businessHourSql = (id: string) => `EXISTS (
    SELECT 1 FROM dsg_bss_business_hour h
    JOIN dsg_bss_space sp ON sp.space_id = h.space_id
    WHERE sp.sucursal_id = ${id} AND h.is_closed = false
)`;

// Sucursal publicada en el portal: operatividad, algún espacio y horario abierto en alguno de ellos.
export const publishedSucursalSql = (id: string) => `${operationSql(id)} AND ${spaceSql(id)} AND ${businessHourSql(id)}`;

/**
 * Qué tiene cargado la sucursal: apertura y cierre, alguna red social, algún espacio, horario abierto
 * en alguno de sus espacios, cuenta de pago manual y Mercado Pago activos. Una sola consulta.
 */
export const findBySucursalId = async (sucursalId: number): Promise<SetupGuideRecord> => {
    const [row] = await sequelize.query<SetupGuideRecord>(`
        SELECT
            ${operationSql(':sucursalId')} AS operation,
            EXISTS (
                SELECT 1 FROM dsg_bss_configuration c
                WHERE c.sucursal_id = :sucursalId
                  AND COALESCE(NULLIF(c.social_facebook, ''), NULLIF(c.social_instagram, ''), NULLIF(c.social_tiktok, ''),
                               NULLIF(c.social_youtube, ''), NULLIF(c.social_whatsapp, '')) IS NOT NULL
            ) AS socials,
            ${spaceSql(':sucursalId')} AS space,
            ${businessHourSql(':sucursalId')} AS business_hour,
            EXISTS (
                SELECT 1 FROM dsg_bss_payment_account pa WHERE pa.sucursal_id = :sucursalId AND pa.is_active = true
            ) AS payment_manual,
            EXISTS (
                SELECT 1 FROM dsg_bss_mercadopago_credential mp WHERE mp.sucursal_id = :sucursalId AND mp.is_active = true
            ) AS payment_mercado_pago`,
        { replacements: { sucursalId }, type: QueryTypes.SELECT });

    return row;
};
