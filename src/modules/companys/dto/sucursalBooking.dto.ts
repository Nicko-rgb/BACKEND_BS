import { toCurrencyDto } from './currency.dto';
import type { Rating, Space } from '../database/models';
import type { SucursalBookingDetail, SucursalBookingRow } from '../interfaces/sucursalBooking.interface';

// 'HH:mm:ss' → 'HH:mm'
const toShortTime = (time?: string | null) => time?.slice(0, 5) ?? null;

// Texto separado por comas → lista sin vacíos.
const toList = (text?: string | null) => text?.split(',').map((item) => item.trim()).filter(Boolean) ?? [];

const toLocation = (...names: (string | null | undefined)[]) => names.map((name) => name?.trim()).filter(Boolean).join(', ') || null;

export const toSucursalBookingDto = (row: SucursalBookingRow) => ({
    publicId: row.public_id,
    name: row.name,
    address: row.address,
    location: toLocation(row.ubigeo_name, row.province_name, row.department_name),
    bannerUrl: row.banner_url,
    minPrice: row.min_price,
    features: toList(row.features),
    currency: toCurrencyDto(row),
    sports: row.sports,
});

// Espacio para el portal: catálogos, equipamiento y galería (principal primero).
const toSpaceBookingDto = (space: Space) => {
    const gallery = [...(space.media ?? [])].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));

    return {
        publicId: space.public_id,
        name: space.name,
        sport: space.sportType?.name ?? null,
        category: space.sportCategory?.name ?? null,
        surface: space.surfaceType?.name ?? null,
        capacity: space.capacity,
        dimensions: space.dimensions,
        equipment: toList(space.equipment),
        minBookingMinutes: space.minimum_booking_minutes,
        gallery: gallery.map((media) => ({ url: media.file_url, type: media.type })),
    };
};

const toReviewDto = (review: Rating) => ({
    id: review.rating_id,
    author: [review.user?.first_name, review.user?.last_name].filter(Boolean).join(' ') || 'Usuario',
    score: review.score,
    title: review.title,
    comment: review.comment,
    ratedAt: review.rated_at,
});

/** Detalle del portal: datos de la sucursal, contacto, valoración, reseñas y espacios agrupados por deporte. */
export const toSucursalBookingDetailDto = ({ sucursal, banner, rating, reviews }: SucursalBookingDetail) => {
    const config = sucursal.sucursalConfiguration;
    const ubigeo = sucursal.ubigeo;
    const spaces = [...(sucursal.spaces ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map(toSpaceBookingDto);
    const sportNames = [...new Set(spaces.map((space) => space.sport ?? 'Otros'))].sort();
    const whatsapp = config?.social_whatsapp?.replace(/\D/g, '');

    return {
        publicId: sucursal.public_id,
        name: sucursal.name,
        description: sucursal.description,
        address: sucursal.address,
        location: toLocation(ubigeo?.name, ubigeo?.parent?.name, ubigeo?.parent?.parent?.name),
        coordinates: sucursal.latitude && sucursal.longitude
            ? { latitude: Number(sucursal.latitude), longitude: Number(sucursal.longitude) }
            : null,
        phone: sucursal.phone_cell,
        website: sucursal.website,
        bannerUrl: banner?.file_url ?? null,
        openingTime: toShortTime(config?.opening_time),
        closingTime: toShortTime(config?.closing_time),
        minPrice: config?.min_price ?? null,
        currency: toCurrencyDto(sucursal.country),
        features: toList(config?.features),
        socials: {
            facebook: config?.social_facebook || null,
            instagram: config?.social_instagram || null,
            tiktok: config?.social_tiktok || null,
            youtube: config?.social_youtube || null,
        },
        whatsappUrl: whatsapp
            ? `https://wa.me/${whatsapp}${config?.whatsapp_message ? `?text=${encodeURIComponent(config.whatsapp_message)}` : ''}`
            : null,
        rating: { average: rating.average ? Number(rating.average) : null, count: rating.count },
        reviews: reviews.map(toReviewDto),
        sports: sportNames.map((name) => ({ name, spaces: spaces.filter((space) => (space.sport ?? 'Otros') === name) })),
    };
};
