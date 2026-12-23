import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { createManualBookingSchema, registerBookingPaymentSchema, updateBookingStatusSchema } from '../dto/booking.schema';
import { occupancySchema } from '../dto/recursosBooking.schema';
import { create, getDetail, getSpaceOccupancy, registerPayment, updateStatus } from '../controllers/bookingAdmin.controller';

const router = createRouter();

/**
 * @route POST /api/v2/bookings/admin/spaces/:publicId
 * @desc Crea una reservas manual desde admin app
 * @access usuarios admin 'booking.create', 'payment.create'
 */
router.post('/spaces/:spacePublicId',
    resolveAuthorization('booking.create', 'payment.create'),
    validatePublicId('spacePublicId'),
    validateDTO(createManualBookingSchema),
    create
);

/**
 * @route POST /api/v2/bookings/admin/bookings/:bookingPublicId/payments
 * @desc  Registra un cobro de la reserva (ej. el saldo al llegar a la cancha), total o parcial
 * @access payment.confirmed, sobre reservas de espacios dentro del alcance del usuario
 */
router.post('/bookings/:bookingPublicId/payments',
    resolveAuthorization('payment.confirmed'),
    validatePublicId('bookingPublicId'),
    validateDTO(registerBookingPaymentSchema),
    registerPayment
);

/**
 * @route PATCH /api/v2/bookings/admin/bookings/:bookingPublicId/status
 * @desc  Confirma o rechaza una reserva; al rechazarla libera su horario y resta su precio del pago.
 *        Emite 'booking:updated' o 'booking:released'
 * @access booking.confirm para CONFIRMED, booking.cancel para REJECTED, dentro del alcance del usuario
 */
router.patch('/bookings/:bookingPublicId/status',
    resolveAuthorization('booking.confirm', 'booking.cancel'),
    validatePublicId('bookingPublicId'),
    validateDTO(updateBookingStatusSchema),
    updateStatus
);

/**
 * @route GET /api/v2/bookings/admin/bookings/:bookingPublicId
 * @desc  Detalle de una reserva con su cliente y su pago: todas las reservas que incluye y sus movimientos
 * @access booking.view, sobre reservas de espacios dentro del alcance del usuario
 */
router.get('/bookings/:bookingPublicId',
    resolveAuthorization('booking.view'),
    validatePublicId('bookingPublicId'),
    getDetail
);

/**
 * @route GET /api/v2/bookings/admin/spaces/:spacePublicId/occupancy?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * @desc  Franjas ocupadas del espacio en el rango — reservas vigentes con cliente, estado, precio y moneda, y holds activos
 * @access booking.view, sobre espacios dentro del alcance del usuario
 */
router.get('/spaces/:spacePublicId/occupancy',
    resolveAuthorization('booking.view'),
    validatePublicId('spacePublicId'),
    validateQuery(occupancySchema),
    getSpaceOccupancy
);

export default router;
