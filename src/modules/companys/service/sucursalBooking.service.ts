import * as SucursalBookingRepository from '../repository/sucursalBooking.repository';
import * as MediaRepository from '../../system/repository/media.repository';
import { NotFoundError } from '../../../shared/errors/CustomErrors';
import type { SucursalBookingDetail, SucursalBookingListQuery } from '../interfaces/sucursalBooking.interface';

const REVIEWS_LIMIT = 6;

// Sucursales visibles en el portal de reservas: activas y publicadas.
export const listPublished = async (query: SucursalBookingListQuery) => SucursalBookingRepository.findPublished(query);

// Detalle de una sucursal publicada con portada, valoración promedio y últimas reseñas aprobadas.
export const getPublishedDetail = async (publicId: string): Promise<SucursalBookingDetail> => {
    const sucursal = await SucursalBookingRepository.findPublishedByPublicId(publicId);
    if (!sucursal) throw new NotFoundError('Sucursal no encontrada o no disponible');

    const [banner, rating, reviews] = await Promise.all([
        MediaRepository.findPrimary(sucursal.company_id, 'Sucursal', 'COVER'),
        SucursalBookingRepository.findRatingSummary(sucursal.company_id),
        SucursalBookingRepository.findApprovedReviews(sucursal.company_id, REVIEWS_LIMIT),
    ]);

    return { sucursal, banner, rating, reviews };
};
