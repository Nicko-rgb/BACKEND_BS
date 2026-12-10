import type { Space } from '../database/models';
import { toCurrencyDto } from './currency.dto';

// 'HH:mm:ss' de la columna TIME → 'HH:mm'
const toShortTime = (time?: string | null) => time?.slice(0, 5) ?? null;

interface SpacePublic {
    publicId: string;
    name: string;
    sport: string | null;
    sportTypeId: number;

    surfaceName: string;
    surfaceTypeId: number;
    categoryName: string;
    sportCategoryId: number;
    capacity: number | null;
    dimensions: string;
    equipment: string | null;
    minimumBookingMinutes: number;
    maximumBookingMinutes: number;
    status: string;
    createdAt: Date;
    parent: {
        tenantId: string;
        sucursalName: string;
        sucursalPublicId: string;
        companyName: string | null;
        companyPublicId: string | null;
    } | null;
    configSucursal: {
        openTime: string | null;
        closeTime: string | null;
    } | null;
    currency: ReturnType<typeof toCurrencyDto>;
}

/**
 * Forma de un espacio para el frontend — solo `public_id` (nunca `space_id`,
 * `sucursal_id` ni `tenant_id`).
 */
export const toSpaceDto = (space: Space): SpacePublic => ({
    publicId: space.public_id,
    name: space.name,
    sport: space.sportType?.name ?? null,
    sportTypeId: space.sport_type_id,
    surfaceName: space.surfaceType?.name ?? '',
    surfaceTypeId: space.surface_type_id,
    categoryName: space.sportCategory?.name ?? '',
    sportCategoryId: space.sport_category_id,
    capacity: space.capacity,
    dimensions: space.dimensions,
    equipment: space.equipment,
    minimumBookingMinutes: space.minimum_booking_minutes,
    maximumBookingMinutes: space.maximum_booking_minutes,
    status: space.status_space,
    createdAt: space.created_at,
    parent: space.sucursal ? {
        tenantId: space.sucursal.tenant_id,
        sucursalName: space.sucursal.name,
        sucursalPublicId: space.sucursal.public_id,
        companyName: space.sucursal.parentCompany?.name ?? null,
        companyPublicId: space.sucursal.parentCompany?.public_id ?? null,
    } : null,
    configSucursal: space.sucursal ? {
        openTime: toShortTime(space.sucursal.sucursalConfiguration?.opening_time),
        closeTime: toShortTime(space.sucursal.sucursalConfiguration?.closing_time),
    } : null,
    currency: toCurrencyDto(space.sucursal?.country),
});

