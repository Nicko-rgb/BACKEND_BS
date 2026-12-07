import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import { purchasePlanSchema, updateCardSchema } from '../dto/subscription.schema';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';
import {
    cancelSubscription, listInvoices, purchasePlan, reactivateSubscription, resendPaymentLink, syncGateway, updatePaymentCard,
} from '../controllers/subscription.controller';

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
 * @route POST /api/v2/saas/subscription/:tenantId/cancel
 * @desc  Cancela la suscripción del tenant: pausa el cobro recurrente, sigue vigente hasta fin de período
 * @access subscription.manage + ser el dueño de la empresa (lo valida el service)
 */
router.post('/:tenantId/cancel',
    resolveAuthorization('subscription.manage'),
    validatePublicId('tenantId'),
    cancelSubscription
);

/**
 * @route POST /api/v2/saas/subscription/:tenantId/reactivate
 * @desc  Reactiva la suscripción cancelada aún vigente: reanuda el cobro recurrente sin cobrar ahora
 * @access subscription.manage + ser el dueño de la empresa (lo valida el service)
 */
router.post('/:tenantId/reactivate',
    resolveAuthorization('subscription.manage'),
    validatePublicId('tenantId'),
    reactivateSubscription
);

/**
 * @route POST /api/v2/saas/subscription/:tenantId/payment-link
 * @desc  Reenvía al dueño el link de pago vigente de la suscripción pendiente
 * @access subscription.manage + ser el dueño de la empresa (lo valida el service)
 */
router.post('/:tenantId/payment-link',
    resolveAuthorization('subscription.manage'),
    validatePublicId('tenantId'),
    resendPaymentLink
);

/**
 * @route POST /api/v2/saas/subscription/:tenantId/purchase
 * @desc  Adquirir plan sin suscripción vigente: elige plan y período, se envía un link de pago nuevo
 * @access subscription.manage + ser el dueño de la empresa (lo valida el service)
 */
router.post('/:tenantId/purchase',
    resolveAuthorization('subscription.manage'),
    validatePublicId('tenantId'),
    validateDTO(purchasePlanSchema),
    purchasePlan
);

/**
 * @route PUT /api/v2/saas/subscription/:tenantId/card
 * @desc  Cambia la tarjeta de la suscripción con el token del Brick de MercadoPago (sin cobro inmediato)
 * @access subscription.manage + ser el dueño de la empresa (lo valida el service)
 */
router.put('/:tenantId/card',
    resolveAuthorization('subscription.manage'),
    validatePublicId('tenantId'),
    validateDTO(updateCardSchema),
    updatePaymentCard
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
