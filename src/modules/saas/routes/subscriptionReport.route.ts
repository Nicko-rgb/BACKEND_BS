import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateQuery } from '../../../shared/middlewares/validateDTO';
import { reportDashboardQuerySchema, reportInvoicesQuerySchema } from '../dto/subscriptionReport.schema';
import { exportReport, getReportDashboard, listReportCharges } from '../controllers/subscriptionReport.controller';

const router = createRouter();

/**
 * @route GET /api/v2/saas/subscription-report/dashboard
 * @desc  Indicadores, ingresos por período y distribución de suscripciones de la plataforma
 * @access subscription.report_view + rol de plataforma, nivel 1 sin tenant (lo valida el service)
 */
router.get('/dashboard',
    resolveAuthorization('subscription.report_view'),
    validateQuery(reportDashboardQuerySchema),
    getReportDashboard
);

/**
 * @route GET /api/v2/saas/subscription-report/charges
 * @desc  Cobros del rango, paginados
 * @access subscription.report_view + rol de plataforma, nivel 1 sin tenant (lo valida el service)
 */
router.get('/charges',
    resolveAuthorization('subscription.report_view'),
    validateQuery(reportInvoicesQuerySchema),
    listReportCharges
);

/**
 * @route GET /api/v2/saas/subscription-report/export
 * @desc  Excel del reporte con los mismos filtros del dashboard
 * @access subscription.report_view + rol de plataforma, nivel 1 sin tenant (lo valida el service)
 */
router.get('/export',
    resolveAuthorization('subscription.report_view'),
    validateQuery(reportDashboardQuerySchema),
    exportReport
);

export default router;
