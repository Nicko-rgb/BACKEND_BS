import { createRouter } from '../../../shared/utils/createRouter';
import { validateParams, validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { resolveOptionalClientAuth } from '../../../shared/middlewares/resolveClientAuth';
import { resolveSessionAuth } from '../../../shared/middlewares/resolveSessionAuth';
import { occupancySchema, sucursalListSchema, ticketParamsSchema } from '../dto/recursosBooking.schema';
import { getPaymentMethods, getSpaceOccupancy, getSpaceSchedule, getSucursal, getTicket, listSucursals } from '../controllers/recursosBooking.controller';

const router = createRouter();

/**
 * @route GET /api/v2/bookings/sucursals
 * @desc  Sucursales activas y publicadas para el portal de reservas — búsqueda por nombre y paginación
 * @access público
 */
router.get('/sucursals',
    validateQuery(sucursalListSchema),
    listSucursals
);

/**
 * @route GET /api/v2/bookings/sucursals/:publicId
 * @desc  Detalle de una sucursal publicada — espacios activos por deporte, galería y reseñas
 * @access público
 */
router.get('/sucursals/:publicId',
    validatePublicId('publicId'),
    getSucursal
);

/**
 * @route GET /api/v2/bookings/sucursals/:publicId/payment-methods
 * @desc  Métodos con los que cobra la sucursal — efectivo, cuentas manuales y Mercado Pago (solo la public key);
 *        los datos de la cuenta manual se incluyen con sesión del portal
 * @access público (sesión opcional)
 */
router.get('/sucursals/:publicId/payment-methods',
    resolveOptionalClientAuth(),
    validatePublicId('publicId'),
    getPaymentMethods
);

/**
 * @route GET /api/v2/bookings/spaces/:spacePublicId/schedule
 * @desc  Horario semanal del espacio — bloques con precio de lunes a domingo, datos del espacio y de su sucursal
 * @access público
 */
router.get('/spaces/:spacePublicId/schedule',
    validatePublicId('spacePublicId'),
    getSpaceSchedule
);

/**
 * @route GET /api/v2/bookings/spaces/:spacePublicId/occupancy?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * @desc  Franjas ocupadas del espacio en el rango — reservas vigentes y holds activos, sin datos personales;
 *        con sesión del portal, isMine marca los holds propios
 * @access público (sesión opcional)
 */
router.get('/spaces/:spacePublicId/occupancy',
    resolveOptionalClientAuth(),
    validatePublicId('spacePublicId'),
    validateQuery(occupancySchema),
    getSpaceOccupancy
);

/**
 * @route GET /api/v2/bookings/:receiptNumber/ticket
 * @desc  Ticket de un pago por su código de recibo: emisor, cliente, totales, deuda, reservas con estado y solo los
 *        movimientos cobrados. Portal: solo los pagos del cliente (si no, 404). Panel: pagos de sucursales en su alcance
 * @access sesión del panel o del portal
 */
router.get('/:receiptNumber/ticket',
    resolveSessionAuth(),
    validateParams(ticketParamsSchema),
    getTicket
);

export default router;
