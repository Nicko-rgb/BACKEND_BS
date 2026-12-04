import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';
import { listInvoices, syncGateway } from '../controllers/subscription.controller';

const router = createRouter();

/**
 * @route GET /api/v2/saas/subscription/:tenantId/invoices
 * @desc  Facturas paginadas de la suscripción del tenant
 * @access subscription.view + pertenecer al tenant
 */
router.get('/:tenantId/invoices',
    resolveAuthorization('subscription.view', 'subscription.manage'),
    validatePublicId('tenantId'),
    validateQuery(paginationQuerySchema),
    listInvoices
);

/**
 * @route POST /api/v2/saas/subscription/:companyPublicId/sync
 * @desc  Relee de MercadoPago los cobros y el estado de la suscripción (registra cobros aprobados pendientes)
 * @access system
 */
router.post('/:companyPublicId/sync',
    resolveAuthorization('system.full_access'),
    validatePublicId('companyPublicId'),
    syncGateway
);

export default router;
