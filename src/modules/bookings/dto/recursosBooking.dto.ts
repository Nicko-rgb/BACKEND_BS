import { toCurrencyDto } from '../../companys/dto/currency.dto';
import type { Rating, Space } from '../../companys/database/models';
import type { SucursalBookingDetail, SucursalBookingRow } from '../../companys/interfaces/sucursalBooking.interface';
import type { PaymentMethod, SpaceOccupancy, SpaceSchedule } from '../interfaces/recursosBooking.interface';
import { DAYS_OF_WEEK } from '../../companys/interfaces/hour.interface';

// 'HH:mm:ss' → 'HH:mm'
const toShortTime = (time?: string | null) => time?.slice(0, 5) ?? null;

const toRange = ({ start_time, end_time }: { start_time: string; end_time: string }) => ({
    startTime: start_time.slice(0, 5),
    endTime: end_time.slice(0, 5),
});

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

/** Horario semanal para el timeline: espacio, sucursal y bloques con precio de cada día (lunes a domingo). */
export const toSpaceScheduleDto = ({ space, hours }: SpaceSchedule) => {
    const sucursal = space.sucursal;
    const config = sucursal?.sucursalConfiguration;

    return {
        space: {
            publicId: space.public_id,
            name: space.name,
            sport: space.sportType?.name ?? null,
            minBookingMinutes: space.minimum_booking_minutes,
            maxBookingMinutes: space.maximum_booking_minutes,
        },
        sucursal: {
            publicId: sucursal?.public_id,
            name: sucursal?.name,
            openingTime: toShortTime(config?.opening_time),
            closingTime: toShortTime(config?.closing_time),
            timeZone: sucursal?.country?.time_zone ?? null,
            currency: toCurrencyDto(sucursal?.country),
            minDepositPercent: config?.min_deposit_percent ?? null,
        },
        week: DAYS_OF_WEEK.map((dayOfWeek) => ({
            dayOfWeek,
            blocks: hours
                .filter((hour) => hour.day_of_week === dayOfWeek)
                .map((hour) => ({ ...toRange(hour), price: hour.price, isClosed: hour.is_closed })),
        })),
    };
};

/** Franjas ocupadas ordenadas por fecha y hora; las reservas con su estado, los holds con su vencimiento e isMine para los del usuario. */
export const toSpaceOccupancyDto = ({ bookings, holds, userId }: SpaceOccupancy) => [
    ...bookings.map((booking) => ({ date: booking.booking_date, ...toRange(booking), type: 'BOOKING', status: booking.status, expiresAt: null, isMine: false })),
    ...holds.map((hold) => ({
        date: hold.booking_date, ...toRange(hold), type: 'HOLD', status: null, expiresAt: hold.expires_at,
        isMine: userId !== null && String(hold.user_id) === String(userId),
    })),
].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

export const toPaymentMethodDto = ({ type, account, publicKey }: PaymentMethod) => ({
    id: type.payment_type_id,
    code: type.code,
    name: type.name,
    description: type.description,
    processingTime: type.processing_time,
    account: account && {
        name: account.account_name,
        number: account.account_number,
        bankName: account.bank_name,
        qrUrl: account.qr_url,
    },
    publicKey,
});
