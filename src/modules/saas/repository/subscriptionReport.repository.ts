import { Op, col, fn } from 'sequelize';
import type { WhereOptions } from 'sequelize';
import { SaaSInvoice, SaaSSubscriptionCompany } from '../database/models';
import { toSequelizePagination } from '../../../shared/utils/paginate';
import type { PaginationQuery } from '../../../shared/types/pagination';
import type { ReportFilters, ReportGroupBy } from '../interfaces/subscriptionReport.interface';

const REPORT_TIME_ZONE = 'America/Lima';
const CHARGED_STATUSES = ['PAID', 'REFUNDED', 'CHARGED_BACK'];
const PERIOD_FORMAT: Record<ReportGroupBy, string> = { day: 'YYYY-MM-DD', month: 'YYYY-MM' };

const companyInclude = (filters: ReportFilters, attributes: string[] = []) => ({
    association: 'company',
    attributes,
    required: true,
    ...(filters.countryId && { where: { country_id: filters.countryId } }),
});

const chargedInvoicesWhere = (filters: ReportFilters): WhereOptions => ({
    paid_at: { [Op.gte]: filters.start, [Op.lt]: filters.end },
    status: { [Op.in]: CHARGED_STATUSES },
    ...(filters.planId && { plan_id: filters.planId }),
    ...(filters.billingPeriod && { billing_period: filters.billingPeriod }),
});

const subscriptionWhere = (filters: ReportFilters): WhereOptions => ({
    ...(filters.planId && { plan_id: filters.planId }),
    ...(filters.billingPeriod && { billing_period: filters.billingPeriod }),
});

export interface InvoiceTotalsRow {
    status: string;
    type: string;
    amount: string;
    fee: string;
    charges: string;
}

// Montos, comisiones y cantidad de cobros del rango por estado y concepto.
export const sumChargesByStatus = async (filters: ReportFilters) => {
    return SaaSInvoice.findAll({
        attributes: [
            'status', 'type',
            [fn('SUM', col('SaaSInvoice.amount')), 'amount'],
            [fn('SUM', col('SaaSInvoice.gateway_fee')), 'fee'],
            [fn('COUNT', col('SaaSInvoice.invoice_id')), 'charges'],
        ],
        where: chargedInvoicesWhere(filters),
        include: [companyInclude(filters)],
        group: ['SaaSInvoice.status', 'SaaSInvoice.type'],
        raw: true,
    }) as unknown as Promise<InvoiceTotalsRow[]>;
};

// Suscripciones distintas con al menos un cobro pagado en el rango.
export const countPayingSubscriptions = async (filters: ReportFilters) => {
    return SaaSInvoice.count({
        where: { ...chargedInvoicesWhere(filters), status: 'PAID' },
        include: [companyInclude(filters)],
        distinct: true,
        col: 'subscription_id',
    });
};

export interface PeriodTotalsRow {
    period: string;
    plan_code: string;
    plan_name: string;
    status: string;
    amount: string;
    fee: string;
}

// Montos del rango por período (hora Lima), plan y estado.
export const sumChargesByPeriod = async (filters: ReportFilters, groupBy: ReportGroupBy) => {
    const period = fn('to_char', fn('timezone', REPORT_TIME_ZONE, col('SaaSInvoice.paid_at')), PERIOD_FORMAT[groupBy]);
    return SaaSInvoice.findAll({
        attributes: [
            [period, 'period'], 'plan_code', 'plan_name', 'status',
            [fn('SUM', col('SaaSInvoice.amount')), 'amount'],
            [fn('SUM', col('SaaSInvoice.gateway_fee')), 'fee'],
        ],
        where: chargedInvoicesWhere(filters),
        include: [companyInclude(filters)],
        group: ['period', 'SaaSInvoice.plan_code', 'SaaSInvoice.plan_name', 'SaaSInvoice.status'],
        raw: true,
    }) as unknown as Promise<PeriodTotalsRow[]>;
};

export interface SubscriptionStateRow {
    status: string;
    isEffective: boolean;
    billingPeriod: string | null;
    planCode: string;
    planName: string;
    total: string;
}

// Suscripciones actuales por estado, vigencia, periodicidad y plan.
export const countSubscriptionsByState = async (filters: ReportFilters) => {
    return SaaSSubscriptionCompany.findAll({
        attributes: [
            [col('subscription.status'), 'status'],
            [col('subscription.is_effective'), 'isEffective'],
            [col('subscription.billing_period'), 'billingPeriod'],
            [col('subscription->plan.code'), 'planCode'],
            [col('subscription->plan.name'), 'planName'],
            [fn('COUNT', col('SaaSSubscriptionCompany.subscription_id')), 'total'],
        ],
        where: { is_primary: true },
        include: [
            {
                association: 'subscription', attributes: [], required: true, where: subscriptionWhere(filters),
                include: [{ association: 'plan', attributes: [], required: true }],
            },
            companyInclude(filters),
        ],
        group: ['subscription.status', 'subscription.is_effective', 'subscription.billing_period', 'subscription->plan.code', 'subscription->plan.name'],
        raw: true,
    }) as unknown as Promise<SubscriptionStateRow[]>;
};

// Suscripciones que perdieron la vigencia con un fin de período dentro del rango.
export const countChurnedSubscriptions = async (filters: ReportFilters) => {
    return SaaSSubscriptionCompany.count({
        where: { is_primary: true },
        include: [
            {
                association: 'subscription', attributes: [], required: true,
                where: { ...subscriptionWhere(filters), is_effective: false, current_period_end: { [Op.gte]: filters.start, [Op.lt]: filters.end } },
            },
            companyInclude(filters),
        ],
    });
};

// Monto del período en curso de las suscripciones que se renuevan, por periodicidad.
export const sumRecurringAmountByBillingPeriod = async (filters: ReportFilters, now: Date) => {
    return SaaSInvoice.findAll({
        attributes: ['billing_period', [fn('SUM', col('SaaSInvoice.amount')), 'amount']],
        where: {
            status: 'PAID',
            period_start: { [Op.lte]: now },
            period_end: { [Op.gt]: now },
            ...(filters.planId && { plan_id: filters.planId }),
            ...(filters.billingPeriod && { billing_period: filters.billingPeriod }),
        },
        include: [
            { association: 'subscription', attributes: [], required: true, where: { is_effective: true, status: { [Op.in]: ['ACTIVE', 'PAST_DUE'] } } },
            companyInclude(filters),
        ],
        group: ['SaaSInvoice.billing_period'],
        raw: true,
    }) as unknown as Promise<{ billing_period: string; amount: string }[]>;
};

const chargesQuery = (filters: ReportFilters) => ({
    where: chargedInvoicesWhere(filters),
    include: [
        { ...companyInclude(filters, ['name']), include: [{ association: 'country', attributes: ['country'] }] },
        { association: 'subscription', attributes: ['status', 'is_effective'], required: true },
    ],
    order: [['paid_at', 'DESC'], ['invoice_id', 'DESC']] as [string, string][],
});

// Cobros del rango, del más reciente al más antiguo.
export const findChargesPage = async (filters: ReportFilters, pagination: PaginationQuery) => {
    return SaaSInvoice.findAndCountAll({ ...chargesQuery(filters), ...toSequelizePagination(pagination) });
};

export const findAllCharges = async (filters: ReportFilters) => SaaSInvoice.findAll(chargesQuery(filters));
