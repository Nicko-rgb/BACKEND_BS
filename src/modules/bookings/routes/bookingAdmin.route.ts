import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { createManualBookingSchema, registerBookingPaymentSchema, rescheduleBookingSchema, returnSurplusSchema, updateBookingStatusSchema, updateMovementStatusSchema } from '../dto/booking.schema';
import { adminOccupancySchema } from '../dto/recursosBooking.schema';
import { create, getBookingDetails, getDetail, getMovementDetails, getSpaceOccupancy, registerPayment, reschedule, returnSurplus, updateMovementStatus, updateStatus } from '../controllers/bookingAdmin.controller';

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
 * @desc  Registra un cobro del saldo (ej. al llegar a la cancha), total o parcial, también en pagos de Mercado Pago;
 *        sin mínimo, hasta el saldo menos lo que está por confirmar (comprobantes, cobros en proceso)
 * @access payment.confirmed, sobre reservas de espacios dentro del alcance del usuario
 */
router.post('/bookings/:bookingPublicId/payments',
    resolveAuthorization('payment.confirmed'),
    validatePublicId('bookingPublicId'),
    validateDTO(registerBookingPaymentSchema),
    registerPayment
);

/**
 * @route POST /api/v2/bookings/admin/bookings/:bookingPublicId/returns
 * @desc  Registra la devolución en persona de todo lo cobrado de más sobre el total del pago (ej. tras bajar el precio);
 *        el monto lo calcula el backend y queda como movimiento de salida
 * @access payment.refused, sobre reservas de espacios dentro del alcance del usuario
 */
router.post('/bookings/:bookingPublicId/returns',
    resolveAuthorization('payment.refused'),
    validatePublicId('bookingPublicId'),
    validateDTO(returnSurplusSchema),
    returnSurplus
);

/**
 * @route PATCH /api/v2/bookings/admin/bookings/:bookingPublicId/status-booking
 * @desc  Confirma, completa (tras la hora de fin), marca no asistida (tras la hora de inicio) o rechaza una reserva;
 *        al rechazarla libera su horario y resta su precio del pago. Emite 'booking:updated' o 'booking:released'
 * @access booking.confirm para CONFIRMED, COMPLETED y NO_SHOW; booking.cancel para REJECTED; dentro del alcance del usuario
 */
router.patch('/bookings/:bookingPublicId/status-booking',
    resolveAuthorization('booking.confirm', 'booking.cancel'),
    validatePublicId('bookingPublicId'),
    validateDTO(updateBookingStatusSchema),
    updateStatus
);

/**
 * @route PATCH /api/v2/bookings/admin/bookings/:bookingPublicId/reschedule
 * @desc  Reprograma una reserva confirmada, reprogramada o no asistida dentro de su espacio: fecha, horas y precio
 *        (ajusta el total del pago: si sube queda saldo pendiente, si baja de lo cobrado queda sobrante por devolver).
 *        Pasa a RESCHEDULED; la pendiente primero se confirma y la no asistida debe cambiar de fecha u horario.
 *        Emite 'booking:released' y 'booking:created', o 'booking:updated' si solo cambia el precio
 * @access booking.confirm; además payment.create si cambia el precio; dentro del alcance del usuario
 */
router.patch('/bookings/:bookingPublicId/reschedule',
    resolveAuthorization('booking.confirm'),
    validatePublicId('bookingPublicId'),
    validateDTO(rescheduleBookingSchema),
    reschedule
);

/**
 * @route PATCH /api/v2/bookings/admin/movements/:movementPublicId/status-movement
 * @desc  Aprueba (PAID) o rechaza (FAILED, con motivo opcional) un comprobante por revisar, o reembolsa (REFUNDED) un cobro
 *        completo con motivo opcional: Mercado Pago por su API, efectivo y Plin solo se registran. No deja sin cubrir reservas
 *        iniciadas o cerradas ni cambia el estado de las reservas. Devuelve la reserva con su pago actualizado
 * @access payment.confirmed para PAID, payment.refused para FAILED y REFUNDED, dentro del alcance del usuario
 */
router.patch('/movements/:movementPublicId/status-movement',
    resolveAuthorization('payment.confirmed', 'payment.refused'),
    validatePublicId('movementPublicId'),
    validateDTO(updateMovementStatusSchema),
    updateMovementStatus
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
 * @route GET /api/v2/bookings/admin/bookings/:bookingPublicId/details
 * @desc  Foto actual de una reserva: espacio, horario, precio, estado, cliente, notas, motivo de rechazo,
 *        quién registró su pago y quién la modificó por última vez
 * @access booking.view, sobre reservas de espacios dentro del alcance del usuario
 */
router.get('/bookings/:bookingPublicId/details',
    resolveAuthorization('booking.view'),
    validatePublicId('bookingPublicId'),
    getBookingDetails
);

/**
 * @route GET /api/v2/bookings/admin/movements/:movementPublicId/details
 * @desc  Movimiento completo: tipo, canal, origen, cobro o devolución, estado y motivo, comprobante, quién lo registró,
 *        recibió y modificó por última vez, y datos de Mercado Pago (id, método, detalle, comisión)
 * @access booking.view, sobre pagos de reservas de espacios dentro del alcance del usuario
 */
router.get('/movements/:movementPublicId/details',
    resolveAuthorization('booking.view'),
    validatePublicId('movementPublicId'),
    getMovementDetails
);

/**
 * @route GET /api/v2/bookings/admin/spaces/:spacePublicId/occupancy?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&showAll=true
 * @desc  Reservas del espacio en el rango con cliente, estado, precio y moneda, y holds activos; por defecto las que
 *        ocupan horario, con showAll también las canceladas y rechazadas
 * @access booking.view, sobre espacios dentro del alcance del usuario
 */
router.get('/spaces/:spacePublicId/occupancy',
    resolveAuthorization('booking.view'),
    validatePublicId('spacePublicId'),
    validateQuery(adminOccupancySchema),
    getSpaceOccupancy
);

export default router;
