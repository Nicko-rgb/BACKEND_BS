// CHECKOUT PÚBLICO DEL PORTAL DE RESERVAS

import { createRouter } from '../../../shared/utils/createRouter';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import { checkoutSchema, checkoutLeadSchema } from '../dto/checkout.schema';
import { checkout, trackLead } from '../controllers/checkout.controller';

const router = createRouter();

/**
 * @route POST /api/v2/saas/checkout
 * @desc  Registra empresa y dueño y suscribe el plan cobrando con la tarjeta del Brick
 * @access Público (rate limit propio en app.ts)
 */
router.post('/checkout', validateDTO(checkoutSchema), checkout);

/**
 * @route POST /api/v2/saas/leads
 * @desc  Crea o actualiza el seguimiento del checkout por lead_uuid
 * @access Público
 */
router.post('/leads', validateDTO(checkoutLeadSchema), trackLead);

export default router;
