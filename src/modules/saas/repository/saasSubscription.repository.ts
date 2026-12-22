import { Op } from 'sequelize';
import type { CreationAttributes, InferAttributes, Transaction } from 'sequelize';
import { SaaSSubscription, SaaSSubscriptionCompany } from '../database/models';
import type { CompanyPlanSummary } from '../interfaces/plan.interface';

// Membresías (empresa + is_primary) de las empresas de un tenant.
export const findMembershipsByTenantId = async (tenantId: string) => {
    return SaaSSubscriptionCompany.findAll({
        attributes: ['company_id', 'is_primary'],
        include: [{ association: 'company', attributes: [], where: { tenant_id: tenantId }, required: true }],
    });
};

/**
 * Plan/suscripción que cubre a cada empresa dada — una sola query con JOIN para toda la
 * lista de ids, nunca una por fila. Empresas sin suscripción no aparecen en el resultado
 * (el caller decide qué mostrar en ese caso). Usado por company.service.ts para armar el
 * listado de empresas con su plan.
 *
 * No filtra por `is_primary`: ese flag distingue, DENTRO de una suscripción Multi-Empresa,
 * cuál de las empresas cubiertas es la titular de facturación (a la que apunta
 * SaaSInvoice.company_id) — no identifica "el plan" de una empresa puntual. Filtrar por
 * is_primary=true dejaría sin plan a toda empresa secundaria de un plan Business.
 * Cada empresa tiene un único vínculo, protegido por índice único.
 */
export const findPlansByCompanyIds = async (companyIds: number[], transaction?: Transaction): Promise<Record<number, CompanyPlanSummary>> => {
    const result: Record<number, CompanyPlanSummary> = {};
    if (companyIds.length === 0) return result;

    const rows = await SaaSSubscriptionCompany.findAll({
        where: { company_id: { [Op.in]: companyIds } },
        include: [{ association: 'subscription', include: [{ association: 'plan' }] }],
        transaction,
    });

    rows.forEach((row) => {
        const subscription = row.subscription;
        const plan = subscription?.plan;
        if (!subscription || !plan) return;

        result[row.company_id] = {
            subscriptionId: subscription.subscription_id,
            status: subscription.status,
            isEffective: subscription.is_effective === true,
            currentPeriodStart: subscription.current_period_start,
            currentPeriodEnd: subscription.current_period_end,
            allowsMultiCompany: plan.allows_multi_company,
            hasAdvancedReports: plan.has_advanced_reports,
            planId: plan.plan_id,
            planPublicId: plan.public_id,
            planName: plan.name,
            planCode: plan.code,
            maxSubsidiaries: plan.max_subsidiaries,
            maxSpaces: plan.max_spaces,
            maxUsers: plan.max_users,
            maxInvoicesMonthly: plan.max_invoices_monthly,
            notificationsTier: plan.notifications_tier,
        };
    });

    return result;
};

// Plan/suscripción de una sola empresa, para no repetir el join en cada lugar que solo
// necesita una empresa puntual (ej. planLimits.service.ts).
export const findPlanByCompanyId = async (companyId: number, transaction?: Transaction): Promise<CompanyPlanSummary | null> => {
    const result = await findPlansByCompanyIds([companyId], transaction);
    return result[companyId] ?? null;
};

/**
 * Suscripción completa (con su plan) que cubre a una empresa, en CUALQUIER estado —
 * a diferencia de `findPlanByCompanyId`, devuelve el modelo con todos sus campos
 * (estado, período, gateway, cancelación programada) y no solo el resumen del plan.
 * La usa la gestión de suscripciones: la vista tiene que poder mostrar una suscripción
 * vencida, así que no pasa por `getActivePlanForCompany` (que corta con 409).
 */
export const findByCompanyId = async (companyId: number, transaction?: Transaction): Promise<SaaSSubscription | null> => {
    const membership = await SaaSSubscriptionCompany.findOne({
        where: { company_id: companyId },
        include: [{ association: 'subscription', include: [{ association: 'plan' }] }],
        transaction,
    });

    return membership?.subscription ?? null;
};

// Suscripción del tenant, con su plan y la empresa titular.
export const findByTenantId = async (tenantId: string) => {
    const membership = await SaaSSubscriptionCompany.findOne({
        where: { is_primary: true },
        include: [
            { association: 'company', attributes: ['company_id', 'public_id', 'name'], where: { tenant_id: tenantId }, required: true },
            { association: 'subscription', required: true, include: [{ association: 'plan' }] },
        ],
    });

    return membership ? { subscription: membership.subscription!, primaryCompany: membership.company! } : null;
};

// Empresa titular de una suscripción. Los identificadores internos se filtran en el DTO.
export const findPrimaryCompany = async (subscriptionId: number, transaction?: Transaction) => {
    const row = await SaaSSubscriptionCompany.findOne({
        where: { subscription_id: subscriptionId, is_primary: true },
        include: [{ association: 'company', attributes: ['company_id', 'public_id', 'name', 'tenant_id', 'parent_company_id'] }],
        transaction,
    });

    return row?.company ?? null;
};

// Crea la suscripción dentro de una transacción — solo una ACTIVE nace vigente salvo que se indique.
export const create = async (data: CreationAttributes<SaaSSubscription>, transaction: Transaction) => {
    const isEffective = data.is_effective ?? data.status === 'ACTIVE';
    return SaaSSubscription.create({ ...data, is_effective: isEffective }, { transaction });
};

// El caller debe indicar si es titular o hermana; nunca promover una hermana por defecto.
export const linkToCompany = async (subscriptionId: number, companyId: number, isPrimary: boolean, transaction: Transaction) => {
    return SaaSSubscriptionCompany.create({ subscription_id: subscriptionId, company_id: companyId, is_primary: isPrimary }, { transaction });
};

// Saca a una empresa de la suscripción de su grupo.
export const unlinkCompany = async (companyId: number, transaction: Transaction) => {
    await SaaSSubscriptionCompany.destroy({ where: { company_id: companyId }, transaction });
};

// Borrado físico de la suscripción y sus vínculos con empresas.
export const hardDeleteById = async (subscriptionId: number, transaction: Transaction) => {
    await SaaSSubscriptionCompany.destroy({ where: { subscription_id: subscriptionId }, transaction });
    await SaaSSubscription.destroy({ where: { subscription_id: subscriptionId }, transaction });
};

export const lockById = async (subscriptionId: number, transaction: Transaction) => {
    return SaaSSubscription.findByPk(subscriptionId, { transaction, lock: transaction.LOCK.UPDATE });
};

// Actualiza parcialmente la instancia ya cargada — usado por el webhook de MercadoPago para
// activar la suscripción (o por cualquier otro flujo que ya tenga la fila en mano).
export const update = async (subscription: SaaSSubscription, data: Partial<InferAttributes<SaaSSubscription>>, transaction?: Transaction) => {
    return subscription.update(data, { transaction });
};

// Suscripciones pendientes cuyo link de pago ya venció.
export const findExpiredPaymentLinks = async (now = new Date()) => {
    return SaaSSubscription.findAll({
        where: { status: 'PENDING', gateway_subscription_id: { [Op.ne]: null }, payment_link_expires_at: { [Op.lte]: now } },
    });
};

const RECURRING_MP = { gateway: 'MERCADOPAGO', status: { [Op.in]: ['ACTIVE', 'PAST_DUE'] } };

/**
 * Quita la vigencia a las suscripciones cuyo período terminó. Las de MercadoPago activas o con
 * cobro rechazado, solo si terminaron antes de `chargeLimit`; el resto, al terminar el período.
 */
export const expireEffectiveSubscriptions = async (chargeLimit: Date, now = new Date()): Promise<number> => {
    const [canceled] = await SaaSSubscription.update({ is_effective: false }, {
        where: { is_effective: true, status: 'CANCELED', current_period_end: { [Op.lte]: now } },
    });
    const [recurring] = await SaaSSubscription.update({ is_effective: false, status: 'PAST_DUE' }, {
        where: { is_effective: true, ...RECURRING_MP, current_period_end: { [Op.lte]: chargeLimit } },
    });
    const [manual] = await SaaSSubscription.update({ is_effective: false, status: 'PAST_DUE' }, {
        where: {
            is_effective: true,
            gateway: { [Op.ne]: 'MERCADOPAGO' },
            status: { [Op.ne]: 'CANCELED' },
            current_period_end: { [Op.lte]: now },
        },
    });
    return canceled + recurring + manual;
};

// Suscripciones de MercadoPago aún vigentes sin cobro de renovación antes de `chargeLimit`, con su plan.
export const findUnpaidEnded = async (chargeLimit: Date) => {
    return SaaSSubscription.findAll({
        where: { is_effective: true, ...RECURRING_MP, current_period_end: { [Op.lte]: chargeLimit } },
        include: [{ association: 'plan' }],
    });
};

export const findWithPlanById = async (subscriptionId: number) => {
    return SaaSSubscription.findByPk(subscriptionId, { include: [{ association: 'plan' }] });
};

// Canceladas aún vigentes cuyo período terminó, con su plan (las que el job va a dar de baja).
export const findCanceledEnded = async (now = new Date()) => {
    return SaaSSubscription.findAll({
        where: { is_effective: true, status: 'CANCELED', current_period_end: { [Op.lte]: now } },
        include: [{ association: 'plan' }],
    });
};

// Suscripción por su Preapproval de MercadoPago, con su plan y las empresas que cubre.
export const findByPreapprovalId = async (preapprovalId: string) => {
    return SaaSSubscription.findOne({
        where: { gateway_subscription_id: preapprovalId },
        include: [{ association: 'plan' }, { association: 'subscriptionCompanies' }],
    });
};
