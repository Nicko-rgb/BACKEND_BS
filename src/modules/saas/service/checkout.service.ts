import sequelize from '../../../config/db';
import logger from '../../../config/logger';
import { idPublicId } from '../../../shared/utils/ids';
import { BadRequestError, ConflictError } from '../../../shared/errors/CustomErrors';
import * as SaaSPlanRepository from '../repository/saasPlan.repository';
import * as SaaSSeguimientoRepository from '../repository/saasSeguimiento.repository';
import { assertCompanyRegistrable, createPrimaryCompany } from '../../companys/service/company.service';
import { purgeUnpaidTenant } from '../../companys/service/companyDeletion.service';
import { cancelPreapproval } from '../../../config/mercadopago';
import { toErrorMessage } from '../../../shared/errors/errorUtils';
import { findPreapprovalIdByReference, openSubscription, subscribeWithCard } from './saasCheckout.service';
import { notifyCompanyWelcome } from './subscriptionLifecycle.service';
import type { SaaSSubscription } from '../database/models';
import type { CheckoutInput, CheckoutLeadInput } from '../interfaces/checkout.interface';

// Cancela en MercadoPago el preapproval que alcanzó a crearse aunque el pago haya fallado (p. ej. timeout).
const cancelOrphanPreapproval = async (subscription: SaaSSubscription, payerEmail: string) => {
    const subscriptionId = subscription.subscription_id;
    try {
        const preapprovalId = subscription.gateway_subscription_id ?? await findPreapprovalIdByReference(subscription, payerEmail);
        if (!preapprovalId) return;
        await cancelPreapproval(preapprovalId);
        logger.warn(`[CheckoutService] Preapproval ${preapprovalId} de la suscripción ${subscriptionId} cancelado tras el pago fallido`);
    } catch (error: unknown) {
        logger.error(`[CheckoutService] No se pudo verificar o cancelar el preapproval de la suscripción ${subscriptionId} (external_reference) — revisar en MercadoPago`, { error: toErrorMessage(error) });
    }
};

// Pago fallido: deshace el alta para que el cliente reintente desde cero.
const discardRegistration = async (subscription: SaaSSubscription, tenantId: string, payerEmail: string) => {
    await cancelOrphanPreapproval(subscription, payerEmail);
    try {
        await purgeUnpaidTenant(tenantId, Number(subscription.subscription_id));
    } catch (error: unknown) {
        logger.error(`[CheckoutService] No se pudo borrar el tenant ${tenantId} tras el pago fallido — queda en 'P' sin cobro`, { error: toErrorMessage(error) });
    }
};

/**
 * Alta pública con pago directo: registra dueño, empresa en 'P' y suscripción, y recién después cobra
 * con la tarjeta del Brick. Si el pago falla por cualquier motivo, el tenant se borra físicamente.
 */
export const checkout = async ({ company, owner, plan: planInput, card, lead_uuid }: CheckoutInput) => {
    const plan = await SaaSPlanRepository.findByPublicId(planInput.plan_public_id);
    if (!plan?.is_active) throw new BadRequestError('El plan seleccionado no existe o no está activo.');
    if (plan.max_users !== null && plan.max_users < 1) throw new ConflictError('El plan debe permitir al menos un usuario para registrar al dueño.');
    await assertCompanyRegistrable(company);

    const registered = await sequelize.transaction(async (transaction) => {
        const primary = await createPrimaryCompany(company, { ...owner, country_id: company.country_id }, idPublicId(), null, transaction);
        const subscription = await openSubscription({
            companyId: Number(primary.company.company_id),
            planId: plan.plan_id,
            billingPeriod: planInput.billing_period,
            leadUuid: lead_uuid,
        }, transaction);
        return { ...primary, subscription };
    });

    const payerEmail = registered.owner.email ?? '';
    try {
        await subscribeWithCard(registered.subscription, plan, payerEmail, card);
    } catch (err) {
        await discardRegistration(registered.subscription, registered.company.tenant_id, payerEmail);
        throw err;
    }

    await notifyCompanyWelcome({ company: registered.company, owner: registered.owner, planName: plan.name, createdBy: Number(registered.owner.user_id) });
    return { company: registered.company, subscription: registered.subscription, plan };
};

// Guarda el avance del wizard; el plan se resuelve por su publicId.
export const trackLead = async ({ plan_public_id, ...lead }: CheckoutLeadInput) => {
    const plan = plan_public_id ? await SaaSPlanRepository.findByPublicId(plan_public_id) : null;
    await SaaSSeguimientoRepository.upsertByLeadUuid({ ...lead, plan_id: plan?.plan_id ?? null, plan_code: plan?.code ?? null });
};
