import type { PaginationQuery } from '../../../shared/types/pagination';

export type ReportGroupBy = 'day' | 'month';

export interface ReportQuery {
    from: string;
    to: string;
    planPublicId?: string;
    billingPeriod?: 'monthly' | 'yearly';
    countryId?: number;
}

export interface ReportDashboardQuery extends ReportQuery {
    groupBy: ReportGroupBy;
}

export type ReportInvoicesQuery = ReportQuery & PaginationQuery;

// Filtros ya resueltos: rango [start, end) en instantes y el plan como id interno.
export interface ReportFilters {
    start: Date;
    end: Date;
    planId?: number;
    billingPeriod?: string;
    countryId?: number;
}

// Estado de la suscripción combinado con su vigencia.
export type ReportSubscriptionState = 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELED' | 'ENDED' | 'PENDING';

export interface ReportRevenueSummary {
    gross: number;
    fee: number;
    refunded: number;
    net: number;
    charges: number;
    payingSubscriptions: number;
    averagePerSubscription: number;
    newSubscriptions: number;
}

export interface ReportSubscriptionSummary {
    effective: number;
    mrr: number;
    churned: number;
    byState: Record<ReportSubscriptionState, number>;
}

export interface ReportSeriesPoint {
    period: string;
    gross: number;
    fee: number;
    refunded: number;
    net: number;
    plans: Record<string, number>;
}

export interface ReportPlanSlice {
    code: string;
    name: string;
    total: number;
}

export interface ReportDashboard {
    revenue: ReportRevenueSummary;
    subscriptions: ReportSubscriptionSummary;
    series: ReportSeriesPoint[];
    seriesPlans: Omit<ReportPlanSlice, 'total'>[];
    byPlan: ReportPlanSlice[];
    byBillingPeriod: { billingPeriod: string; total: number }[];
}
