import * as SubscriptionReportRepository from '../repository/subscriptionReport.repository';
import * as SaaSPlanRepository from '../repository/saasPlan.repository';
import * as CountryRepository from '../../system/repository/country.repository';
import { hasFullCompanyAccess } from '../../../shared/utils/accessScope';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import { buildReportWorkbook } from '../utils/subscriptionReportWorkbook';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type {
    ReportDashboard, ReportDashboardQuery, ReportFilters, ReportGroupBy, ReportInvoicesQuery, ReportQuery,
    ReportSeriesPoint, ReportSubscriptionState,
} from '../interfaces/subscriptionReport.interface';
import type { SubscriptionStateRow } from '../repository/subscriptionReport.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
// Perú no tiene horario de verano: el día de Lima empieza siempre a las 00:00 -05:00.
const LIMA_OFFSET = '-05:00';
const MAX_DAILY_RANGE_DAYS = 366;
const REVERSED_STATUSES = ['REFUNDED', 'CHARGED_BACK'];
const NEW_SUBSCRIPTION_TYPES = ['INITIAL', 'RESUBSCRIPTION'];

const toCents = (value: string | number | null | undefined) => Math.round(Number(value ?? 0) * 100);
const fromCents = (cents: number) => cents / 100;

const assertPlatformUser = (user: AuthenticatedUser) => {
    if (!hasFullCompanyAccess(user)) throw new ForbiddenError('El reporte de suscripciones es solo para usuarios de la plataforma.');
};

// Convierte las fechas del filtro (días de Lima) en el rango [start, end) y el plan en su id.
const resolveFilters = async (query: ReportQuery): Promise<ReportFilters> => {
    const start = new Date(`${query.from}T00:00:00${LIMA_OFFSET}`);
    const end = new Date(new Date(`${query.to}T00:00:00${LIMA_OFFSET}`).getTime() + DAY_MS);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestError('El rango de fechas no es válido.');
    if (end <= start) throw new BadRequestError('La fecha final no puede ser anterior a la inicial.');

    let planId: number | undefined;
    if (query.planPublicId) {
        const plan = await SaaSPlanRepository.findByPublicId(query.planPublicId);
        if (!plan) throw new NotFoundError('El plan seleccionado no existe.');
        planId = Number(plan.plan_id);
    }
    return { start, end, planId, billingPeriod: query.billingPeriod, countryId: query.countryId };
};

// Todos los períodos del rango, para que el gráfico no tenga huecos.
const listPeriods = (from: string, to: string, groupBy: ReportGroupBy): string[] => {
    if (groupBy === 'day') {
        const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
        if (days > MAX_DAILY_RANGE_DAYS) throw new BadRequestError('Agrupa por mes para rangos de más de un año.');
        return Array.from({ length: days }, (_, index) => new Date(Date.parse(from) + index * DAY_MS).toISOString().slice(0, 10));
    }
    const [fromYear, fromMonth] = from.split('-').map(Number);
    const [toYear, toMonth] = to.split('-').map(Number);
    const months = (toYear - fromYear) * 12 + (toMonth - fromMonth) + 1;
    return Array.from({ length: months }, (_, index) => {
        const date = new Date(Date.UTC(fromYear, fromMonth - 1 + index, 1));
        return date.toISOString().slice(0, 7);
    });
};

const toSubscriptionState = (row: Pick<SubscriptionStateRow, 'status' | 'isEffective'>): ReportSubscriptionState => {
    if (row.status === 'PENDING') return 'PENDING';
    if (row.status === 'CANCELED') return row.isEffective ? 'CANCELED' : 'ENDED';
    if (!row.isEffective) return 'SUSPENDED';
    return row.status === 'PAST_DUE' ? 'PAST_DUE' : 'ACTIVE';
};

const buildRevenueSummary = async (filters: ReportFilters) => {
    const [rows, payingSubscriptions] = await Promise.all([
        SubscriptionReportRepository.sumChargesByStatus(filters),
        SubscriptionReportRepository.countPayingSubscriptions(filters),
    ]);
    let gross = 0, fee = 0, refunded = 0, charges = 0, newSubscriptions = 0;
    for (const row of rows) {
        const amount = toCents(row.amount);
        gross += amount;
        charges += Number(row.charges);
        if (REVERSED_STATUSES.includes(row.status)) refunded += amount;
        else fee += toCents(row.fee);
        if (NEW_SUBSCRIPTION_TYPES.includes(row.type)) newSubscriptions += Number(row.charges);
    }
    const net = gross - refunded - fee;
    return {
        gross: fromCents(gross),
        fee: fromCents(fee),
        refunded: fromCents(refunded),
        net: fromCents(net),
        charges,
        payingSubscriptions,
        averagePerSubscription: payingSubscriptions ? fromCents(Math.round(net / payingSubscriptions)) : 0,
        newSubscriptions,
    };
};

const buildSeries = async (filters: ReportFilters, query: ReportDashboardQuery) => {
    const periods = listPeriods(query.from, query.to, query.groupBy);
    const rows = await SubscriptionReportRepository.sumChargesByPeriod(filters, query.groupBy);
    const plans = new Map<string, string>();
    const points = new Map(periods.map((period) => [period, { gross: 0, fee: 0, refunded: 0, plans: {} as Record<string, number> }]));

    for (const row of rows) {
        const point = points.get(row.period);
        if (!point) continue;
        const amount = toCents(row.amount);
        plans.set(row.plan_code, row.plan_name);
        point.gross += amount;
        point.plans[row.plan_code] = (point.plans[row.plan_code] ?? 0) + amount;
        if (REVERSED_STATUSES.includes(row.status)) point.refunded += amount;
        else point.fee += toCents(row.fee);
    }

    const series: ReportSeriesPoint[] = periods.map((period) => {
        const point = points.get(period)!;
        return {
            period,
            gross: fromCents(point.gross),
            fee: fromCents(point.fee),
            refunded: fromCents(point.refunded),
            net: fromCents(point.gross - point.refunded - point.fee),
            plans: Object.fromEntries(Object.entries(point.plans).map(([code, cents]) => [code, fromCents(cents)])),
        };
    });
    return { series, seriesPlans: [...plans].map(([code, name]) => ({ code, name })) };
};

const buildSubscriptionSummary = async (filters: ReportFilters) => {
    const [rows, churned, recurring] = await Promise.all([
        SubscriptionReportRepository.countSubscriptionsByState(filters),
        SubscriptionReportRepository.countChurnedSubscriptions(filters),
        SubscriptionReportRepository.sumRecurringAmountByBillingPeriod(filters, new Date()),
    ]);
    const byState: Record<ReportSubscriptionState, number> = { ACTIVE: 0, PAST_DUE: 0, SUSPENDED: 0, CANCELED: 0, ENDED: 0, PENDING: 0 };
    const byPlan = new Map<string, { code: string; name: string; total: number }>();
    const byBillingPeriod = new Map<string, number>();

    for (const row of rows) {
        const total = Number(row.total);
        byState[toSubscriptionState(row)] += total;
        if (!row.isEffective) continue;
        const slice = byPlan.get(row.planCode) ?? { code: row.planCode, name: row.planName, total: 0 };
        slice.total += total;
        byPlan.set(row.planCode, slice);
        const billingPeriod = row.billingPeriod ?? 'monthly';
        byBillingPeriod.set(billingPeriod, (byBillingPeriod.get(billingPeriod) ?? 0) + total);
    }

    // Ingreso recurrente mensual: lo anual se reparte en 12 meses.
    const mrr = recurring.reduce((total, row) => total + (row.billing_period === 'yearly' ? toCents(row.amount) / 12 : toCents(row.amount)), 0);

    return {
        subscriptions: {
            effective: byState.ACTIVE + byState.PAST_DUE + byState.CANCELED,
            mrr: fromCents(Math.round(mrr)),
            churned,
            byState,
        },
        byPlan: [...byPlan.values()].sort((a, b) => b.total - a.total),
        byBillingPeriod: [...byBillingPeriod].map(([billingPeriod, total]) => ({ billingPeriod, total })),
    };
};

const buildDashboard = async (filters: ReportFilters, query: ReportDashboardQuery): Promise<ReportDashboard> => {
    const [revenue, { series, seriesPlans }, { subscriptions, byPlan, byBillingPeriod }] = await Promise.all([
        buildRevenueSummary(filters),
        buildSeries(filters, query),
        buildSubscriptionSummary(filters),
    ]);
    return { revenue, subscriptions, series, seriesPlans, byPlan, byBillingPeriod };
};

// Indicadores, serie de ingresos y distribución de suscripciones de la plataforma.
export const getDashboard = async (query: ReportDashboardQuery, user: AuthenticatedUser): Promise<ReportDashboard> => {
    assertPlatformUser(user);
    return buildDashboard(await resolveFilters(query), query);
};

// Cobros del rango, paginados.
export const listCharges = async (query: ReportInvoicesQuery, user: AuthenticatedUser) => {
    assertPlatformUser(user);
    const filters = await resolveFilters(query);
    return SubscriptionReportRepository.findChargesPage(filters, { page: query.page, limit: query.limit });
};

// Excel del reporte con los mismos filtros del dashboard.
export const exportReport = async (query: ReportDashboardQuery, user: AuthenticatedUser) => {
    assertPlatformUser(user);
    const filters = await resolveFilters(query);
    const [dashboard, charges, plan, country] = await Promise.all([
        buildDashboard(filters, query),
        SubscriptionReportRepository.findAllCharges(filters),
        filters.planId ? SaaSPlanRepository.findById(filters.planId) : null,
        filters.countryId ? CountryRepository.findById(filters.countryId) : null,
    ]);

    const buffer = await buildReportWorkbook({
        query,
        filterLabels: { plan: plan?.name ?? 'Todos', country: country?.country ?? 'Todos' },
        dashboard,
        charges: charges.map((charge) => ({
            charge,
            state: toSubscriptionState({ status: charge.subscription!.status, isEffective: charge.subscription!.is_effective }),
        })),
    });
    return { buffer, fileName: `reporte-suscripciones_${query.from}_${query.to}.xlsx` };
};
