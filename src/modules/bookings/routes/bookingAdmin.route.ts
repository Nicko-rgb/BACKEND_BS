import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { cancelBookingSchema, createManualBookingSchema, listSpaceBookingsSchema, registerBookingPaymentSchema } from '../dto/booking.schema';
import { occupancySchema } from '../dto/recursosBooking.schema';
import { cancel, confirm, create, listBySpace, listHolds, registerPayment } from '../controllers/bookingAdmin.controller';

const router = createRouter();

// La ruta exige el permiso de acción; el service solo valida que el espacio
// pertenezca a una sucursal dentro del alcance del usuario.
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
 * @route PATCH /api/v2/bookings/admin/bookings/:bookingPublicId/confirm
 * @desc  Confirma una reserva pendiente; se mantiene aunque falte pagar. Emite 'booking:updated'
 * @access booking.confirm, sobre reservas de espacios dentro del alcance del usuario
 */
router.patch('/bookings/:bookingPublicId/confirm',
    resolveAuthorization('booking.confirm'),
    validatePublicId('bookingPublicId'),
    confirm
);

/**
 * @route PATCH /api/v2/bookings/admin/bookings/:bookingPublicId/cancel
 * @desc  Cancela una reserva pendiente o confirmada y libera su horario. Emite 'booking:released'
 * @access booking.cancel, sobre reservas de espacios dentro del alcance del usuario
 */
router.patch('/bookings/:bookingPublicId/cancel',
    resolveAuthorization('booking.cancel'),
    validatePublicId('bookingPublicId'),
    validateDTO(cancelBookingSchema),
    cancel
);

router.get('/spaces/:spacePublicId',
    resolveAuthorization('booking.view'),
    validatePublicId('spacePublicId'),
    validateQuery(listSpaceBookingsSchema),
    listBySpace
);

/**
 * @route GET /api/v2/bookings/admin/spaces/:spacePublicId/holds?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * @desc  Holds activos del espacio entre dos fechas, sin datos del cliente
 * @access booking.view
 */
router.get('/spaces/:spacePublicId/holds',
    resolveAuthorization('booking.view'),
    validatePublicId('spacePublicId'),
    validateQuery(occupancySchema),
    listHolds
);

export default router;
