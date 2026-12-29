import { createRouter } from '../../../shared/utils/createRouter';
import { handleMercadoPagoWebhook } from '../controllers/webhook.controller';

const router = createRouter();

/**
 * @route POST /api/v2/saas/webhooks/mercadopago
 * @desc  Notificaciones de MercadoPago: suscripciones de la plataforma, cuentas conectadas de las sucursales
 *        y cobros de reservas (pagos de una cuenta conectada; ver bookingGateway.service).
 * @access público (verificado por firma x-signature, no por JWT)
 */
router.post('/webhooks/mercadopago', handleMercadoPagoWebhook);

export default router;
