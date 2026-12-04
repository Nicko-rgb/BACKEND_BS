import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validatePublicId } from '../../../shared/middlewares/validateDTO';
import { getDetail, syncGateway } from '../controllers/subscription.controller';

const router = createRouter();

/**
 * @route GET /api/v2/saas/subscription/:companyPublicId/current-plan
 * @desc  Suscripción compartida del grupo de la empresa: plan, estado, vigencia, período,
 *        período de facturación, pasarela y empresa titular.
 * @access subscription.view + acceso a esa empresa (el alcance lo valida el service)
 *
 * Las mutaciones (cambio de plan, cancelar, reanudar, facturas) se agregan en este
 * mismo router, siempre ANTES de la ruta con `:companyPublicId` si son estáticas.
 */
router.get('/:companyPublicId/current-plan', resolveAuthorization('subscription.view'), validatePublicId('companyPublicId'), getDetail);

/**
 * @route POST /api/v2/saas/subscription/:companyPublicId/sync
 * @desc  Relee de MercadoPago los cobros y el estado de la suscripción (registra cobros aprobados pendientes)
 * @access system
 */
router.post('/:companyPublicId/sync', resolveAuthorization('system.full_access'), validatePublicId('companyPublicId'), syncGateway);

export default router;
