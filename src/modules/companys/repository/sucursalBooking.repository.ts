import { Op, QueryTypes } from 'sequelize';
import sequelize from '../../../config/db';
import { publishedSucursalSql } from './setupGuide.repository';
import { toSequelizePagination } from '../../../shared/utils/paginate';
import { Company, Rating, Space } from '../database/models';
import type { SucursalBookingListQuery, SucursalBookingRow, SucursalRatingSummary } from '../interfaces/sucursalBooking.interface';

const WHERE_PUBLISHED = `
    WHERE s.parent_company_id IS NOT NULL
      AND s.deleted_at IS NULL
      AND s.status = 'ACTIVE'
      AND ${publishedSucursalSql('s.company_id')}
      AND (CAST(:search AS TEXT) IS NULL OR s.name ILIKE :search)`;

/**
 * Sucursales activas y publicadas, paginadas y con búsqueda por nombre; con portada, ubigeo, precio mínimo
 * referencial de su configuración, características, moneda y deportes de sus espacios activos.
 */
export const findPublished = async ({ search, ...pagination }: SucursalBookingListQuery) => {
    const { limit, offset } = toSequelizePagination(pagination);
    const replacements = { search: search ? `%${search}%` : null, limit, offset };

    const [rows, [{ count }]] = await Promise.all([
        sequelize.query<SucursalBookingRow>(`
            SELECT
                s.public_id, s.name, s.address,
                u.name AS ubigeo_name, u1.name AS province_name, u2.name AS department_name,
                cfg.min_price, cfg.features,
                m.file_url AS banner_url,
                co.iso_currency, co.currency, co.currency_simbol,
                COALESCE((
                    SELECT array_agg(DISTINCT st.name ORDER BY st.name)
                    FROM dsg_bss_space sp
                    JOIN dsg_bss_sport_type st ON st.sport_type_id = sp.sport_type_id
                    WHERE sp.sucursal_id = s.company_id AND sp.status_space = 'ACTIVE'
                ), '{}') AS sports
            FROM dsg_bss_company s
            JOIN dsg_bss_country co ON co.country_id = s.country_id
            LEFT JOIN dsg_bss_configuration cfg ON cfg.sucursal_id = s.company_id
            LEFT JOIN dsg_bss_ubigeo u ON u.ubigeo_id = s.ubigeo_id
            LEFT JOIN dsg_bss_ubigeo u1 ON u1.ubigeo_id = u.parent_id
            LEFT JOIN dsg_bss_ubigeo u2 ON u2.ubigeo_id = u1.parent_id
            LEFT JOIN dsg_bss_media m ON m.medible_id = s.company_id AND m.medible_type = 'Sucursal'
                AND m.category = 'COVER' AND m.is_primary = true
            ${WHERE_PUBLISHED}
            ORDER BY s.name
            LIMIT :limit OFFSET :offset`,
        { replacements, type: QueryTypes.SELECT }),
        sequelize.query<{ count: number }>(`
            SELECT COUNT(*)::int AS count FROM dsg_bss_company s
            ${WHERE_PUBLISHED}`,
        { replacements, type: QueryTypes.SELECT }),
    ]);

    return { rows, count };
};

// Sucursal activa y publicada por public_id, con ubigeo, moneda, configuración y espacios activos con catálogos y galería.
export const findPublishedByPublicId = async (publicId: string) => Company.findOne({
    where: {
        public_id: publicId,
        parent_company_id: { [Op.ne]: null },
        status: 'ACTIVE',
        [Op.and]: sequelize.literal(publishedSucursalSql('"Company"."company_id"')),
    },
    include: [
        { association: 'country', attributes: ['iso_currency', 'currency', 'currency_simbol'] },
        {
            association: 'ubigeo', attributes: ['name'],
            include: [{ association: 'parent', attributes: ['name'], include: [{ association: 'parent', attributes: ['name'] }] }],
        },
        { association: 'sucursalConfiguration' },
        {
            association: 'spaces', required: false, where: { status_space: 'ACTIVE' },
            include: [
                { association: 'sportType', attributes: ['name'] },
                { association: 'sportCategory', attributes: ['name'] },
                { association: 'surfaceType', attributes: ['name'] },
                { association: 'media', required: false, attributes: ['file_url', 'type', 'is_primary'] },
            ],
        },
    ],
});

export const findRatingSummary = async (sucursalId: number) => {
    const [summary] = await sequelize.query<SucursalRatingSummary>(`
        SELECT ROUND(AVG(score), 1)::text AS average, COUNT(*)::int AS count
        FROM dsg_bss_ratings WHERE sucursal_id = :sucursalId AND status = 'aprobada'`,
    { replacements: { sucursalId }, type: QueryTypes.SELECT });
    return summary;
};

export const findApprovedReviews = async (sucursalId: number, limit: number) => Rating.findAll({
    where: { sucursal_id: sucursalId, status: 'aprobada' },
    attributes: ['rating_id', 'score', 'title', 'comment', 'rated_at'],
    include: [{ association: 'user', attributes: ['first_name', 'last_name'] }],
    order: [['rated_at', 'DESC']],
    limit,
});

// Id y país de una sucursal activa y publicada.
export const findPublishedKeys = async (publicId: string) => Company.findOne({
    attributes: ['company_id', 'country_id'],
    where: {
        public_id: publicId,
        parent_company_id: { [Op.ne]: null },
        status: 'ACTIVE',
        [Op.and]: sequelize.literal(publishedSucursalSql('"Company"."company_id"')),
    },
});

// Espacio activo de una sucursal publicada, con su deporte y la sucursal con su moneda, zona horaria y horario de atención.
export const findPublishedSpace = async (spacePublicId: string) => Space.findOne({
    where: { public_id: spacePublicId, status_space: 'ACTIVE' },
    include: [
        { association: 'sportType', attributes: ['name'] },
        {
            association: 'sucursal', required: true, attributes: ['public_id', 'name'],
            where: {
                parent_company_id: { [Op.ne]: null },
                status: 'ACTIVE',
                [Op.and]: sequelize.literal(publishedSucursalSql('"sucursal"."company_id"')),
            },
            include: [
                { association: 'country', attributes: ['country_id', 'iso_currency', 'currency', 'currency_simbol', 'time_zone'] },
                { association: 'sucursalConfiguration', attributes: ['opening_time', 'closing_time', 'min_deposit_percent'] },
            ],
        },
    ],
});
