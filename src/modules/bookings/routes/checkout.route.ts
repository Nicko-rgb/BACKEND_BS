import { createRouter } from '../../../shared/utils/createRouter';
import { resolveClientAuth } from '../../../shared/middlewares/resolveClientAuth';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import upload from '../../../shared/middlewares/uploadMiddleware';
import { checkoutSchema } from '../dto/checkout.schema';
import { checkout } from '../controllers/checkout.controller';

const router = createRouter();

/**
 * @route POST /api/v2/bookings/checkout
 * @desc  Convierte los holds activos del cliente en el espacio en un pago con una reserva PENDING por hold;
 *        el precio sale de las tarifas del espacio. `amount` opcional: menor al total es un adelanto, desde el
 *        porcentaje mínimo de la sucursal (min_deposit_percent; null = solo pago completo). Efectivo: sin movimiento. Plin: comprobante (`payment_proof`)
 *        y número de operación → movimiento AWAITING_APPROVAL. Yape y tarjeta: cobra con el token del SDK de
 *        Mercado Pago → PAID, EN PROCESO (lo resuelve el webhook) o FAILED (400 con el motivo; los holds siguen).
 *        Emite 'hold:released' y 'booking:created'
 * @access sesión del portal de reservas
 */
router.post('/',
    resolveClientAuth(),
    upload.single('payment_proof'),
    validateDTO(checkoutSchema),
    checkout
);

export default router;
