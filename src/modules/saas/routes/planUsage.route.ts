import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validatePublicId } from '../../../shared/middlewares/validateDTO';
import { getPlanUsage, getPlanUsageOverview } from '../controllers/planUsage.controller';

const router = createRouter();

/**
 * @route GET /api/v2/saas/plan-usage/:tenantId
 * @desc  Suscripción del tenant (plan, estado, vigencia y período) y consumo por empresa y sucursal
 * @access usuarios del tenant, sin permiso específico (el alcance lo valida el service)
 */
router.get('/:tenantId',
    resolveAuthorization(),
    validatePublicId('tenantId'),
    getPlanUsage
);

/**
 * @route GET /api/v2/saas/plan-usage/:tenantId/overview
 * @desc  Detalle del plan del tenant: precios, características, empresa titular y nombres
 * @access subscription.view + pertenecer al tenant
 */
router.get('/:tenantId/overview',
    resolveAuthorization('subscription.view'),
    validatePublicId('tenantId'),
    getPlanUsageOverview
);

export default router;
