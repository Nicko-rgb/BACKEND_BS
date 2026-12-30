import { createRouter } from '../../../shared/utils/createRouter';
import { resolveClientAuth } from '../../../shared/middlewares/resolveClientAuth';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import upload from '../../../shared/middlewares/uploadMiddleware';
import { balancePaymentSchema } from '../dto/checkout.schema';
import { payBalance } from '../controllers/paymentBalance.controller';

const router = createRouter();

/**
 * @route POST /api/v2/bookings/payments/:paymentPublicId/pay
 * @desc  Paga el saldo de un pago del cliente: `amount` opcional (sin él, lo que falta), hasta el saldo menos lo que está
 *        por confirmar, sin mínimo. Plin: comprobante (`payment_proof`) + número de operación → movimiento por revisar.
 *        Yape y tarjeta: cobra con el token del SDK → PAID (confirma las reservas que cubre), EN PROCESO o FAILED (400;
 *        solo falla ese cobro). Efectivo: se paga en la sucursal
 * @access sesión del portal de reservas, dueño del pago
 */
router.post('/:paymentPublicId/pay',
    resolveClientAuth(),
    upload.single('payment_proof'),
    validateDTO(balancePaymentSchema),
    payBalance
);

export default router;
