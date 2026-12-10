import { createRouter } from '../../../shared/utils/createRouter';
import { validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { sucursalBookingListSchema } from '../dto/sucursalBooking.schema';
import { getBookingDetail, listBookings } from '../controllers/sucursalBooking.controller';

const router = createRouter();

/**
 * @route GET /api/v2/sucursal/bookings-list
 * @desc  Sucursales activas y publicadas para el portal de reservas — búsqueda por nombre y paginación
 * @access público
 */
router.get('/bookings-list',
    validateQuery(sucursalBookingListSchema),
    listBookings
);

/**
 * @route GET /api/v2/sucursal/:publicId/booking-detail
 * @desc  Detalle de una sucursal publicada para el portal — espacios activos por deporte, galería y reseñas
 * @access público
 */
router.get('/:publicId/booking-detail',
    validatePublicId('publicId'),
    getBookingDetail
);

export default router;
