import sequelize from '../../../config/db';
import logger from '../../../config/logger';
import { idPublicId } from '../../../shared/utils/ids';
import { BadRequestError, ConflictError } from '../../../shared/errors/CustomErrors';
import * as SaaSPlanRepository from '../repository/saasPlan.repository';
import * as SaaSSeguimientoRepository from '../repository/saasSeguimiento.repository';
import { assertCompanyRegistrable, createPrimaryCompany } from '../../companys/service/company.service';
import { openSubscription, subscribeWithCard } from './saasCheckout.service';
import { closeOnGateway, notifyCompanyWelcome } from './subscriptionLifecycle.service';
import type { SaaSSubscription } from '../database/models';
import type { CheckoutInput, CheckoutLeadInput } from '../interfaces/checkout.interface';

/**
 * Alta pública con pago directo: dueño, empresa en 'P' y suscripción cobrada con la tarjeta del Brick,
 * en una sola transacción. Si MercadoPago rechaza no queda nada; si la base falla tras el cobro, se cancela.
 */
export const checkout = async ({ company, owner, plan: planInput, card, lead_uuid }: CheckoutInput) => {
    const plan = await SaaSPlanRepository.findByPublicId(planInput.plan_public_id);
    if (!plan?.is_active) throw new BadRequestError('El plan seleccionado no existe o no está activo.');
    if (plan.max_users !== null && plan.max_users < 1) throw new ConflictError('El plan debe permitir al menos un usuario para registrar al dueño.');
    await assertCompanyRegistrable(company);

    let charged: SaaSSubscription | null = null;
    const result = await sequelize.transaction(async (transaction) => {
        const primary = await createPrimaryCompany(company, { ...owner, country_id: company.country_id }, idPublicId(), null, transaction);
        const subscription = await openSubscription({
            companyId: Number(primary.company.company_id),
            planId: plan.plan_id,
            billingPeriod: planInput.billing_period,
            leadUuid: lead_uuid,
        }, transaction);
        await subscribeWithCard(subscription, plan, primary.owner.email ?? '', card, transaction);
        charged = subscription;
        return { ...primary, subscription };
    }).catch(async (err) => {
        if (charged) {
            logger.error('[CheckoutService] El alta falló después del cobro: se cancela la suscripción en MercadoPago', { error: err });
            await closeOnGateway(charged);
        }
        throw err;
    });

    await notifyCompanyWelcome({ company: result.company, owner: result.owner, planName: plan.name, createdBy: Number(result.owner.user_id) });
    return { company: result.company, subscription: result.subscription, plan };
};

// Guarda el avance del wizard; el plan se resuelve por su publicId.
export const trackLead = async ({ plan_public_id, ...lead }: CheckoutLeadInput) => {
    const plan = plan_public_id ? await SaaSPlanRepository.findByPublicId(plan_public_id) : null;
    await SaaSSeguimientoRepository.upsertByLeadUuid({ ...lead, plan_id: plan?.plan_id ?? null, plan_code: plan?.code ?? null });
};
