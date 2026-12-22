import { PreApproval, client as mpClient, isSandbox, preApprovalRequest } from '../../../config/mercadopago';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import { BadRequestError, ServiceUnavailableError } from '../../../shared/errors/CustomErrors';
import logger from '../../../config/logger';
import { readErrorProp, toErrorMessage } from '../../../shared/errors/errorUtils';
import { idPublicId } from '../../../shared/utils/ids';
import type { Transaction } from 'sequelize';
import type { SaaSSubscription } from '../database/models';
import type { SaaSPlan } from '../database/models';
import type { PaymentCardInput } from '../interfaces/subscription.interface';

// Nombre que ve el dueño en el checkout y en el comprobante de MercadoPago.
const BRAND_NAME = 'Booking Sport';
// Los planes SaaS se cobran siempre en soles, sin importar el país de la empresa.
export const SAAS_CURRENCY = 'PEN';
export const PAYMENT_LINK_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const PREAPPROVAL_TIMEOUT_MS = 20000;

interface OpenSubscriptionInput {
    companyId: number;
    planId: number;
    billingPeriod: 'monthly' | 'yearly';
    leadUuid: string | null;
}

// Suscripción PENDING de una empresa primaria nueva; se activa con el primer cobro aprobado.
export const openSubscription = async ({ companyId, planId, billingPeriod, leadUuid }: OpenSubscriptionInput, transaction: Transaction) => {
    const subscription = await SaaSSubscriptionRepository.create({
        plan_id: planId,
        public_id: idPublicId(),
        status: 'PENDING',
        billing_period: billingPeriod,
        gateway: 'MERCADOPAGO',
        gateway_payment_id: null,
        gateway_payer_email: null,
        current_period_start: null,
        current_period_end: null,
        cancel_at_period_end: false,
        lead_uuid: leadUuid,
    }, transaction);
    await SaaSSubscriptionRepository.linkToCompany(Number(subscription.subscription_id), companyId, true, transaction);
    return subscription;
};

// MercadoPago no tiene `frequency_type: 'years'`: el plan anual se cobra cada 12 meses.
const recurringFrequency = (isYearly: boolean) => ({ frequency: isYearly ? 12 : 1, frequency_type: 'months' });

// Con credenciales de prueba el pagador tiene que ser el comprador de prueba.
const resolvePayerEmail = (ownerEmail: string): string => (
    isSandbox && process.env.MP_TEST_PAYER_EMAIL ? process.env.MP_TEST_PAYER_EMAIL : ownerEmail
);

const isRateLimited = (error: unknown) => Number(readErrorProp(error, 'status')) === 429;

// Reintenta hasta 2 veces la llamada cuando MercadoPago responde 429.
const retryOnRateLimit = async <T>(call: () => Promise<T>, attempt = 1): Promise<T> => {
    try {
        return await call();
    } catch (error: unknown) {
        if (attempt > 2 || !isRateLimited(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
        return retryOnRateLimit(call, attempt + 1);
    }
};

// Cuerpo común del Preapproval: motivo, pagador, referencia a la suscripción y cobro recurrente del plan.
const preapprovalBody = (subscription: SaaSSubscription, plan: SaaSPlan, payerEmail: string) => {
    const isYearly = subscription.billing_period === 'yearly';
    return {
        reason: `Suscripción a ${BRAND_NAME} ${plan.name} — ${isYearly ? 'Anual' : 'Mensual'}`,
        payer_email: resolvePayerEmail(payerEmail),
        external_reference: String(subscription.subscription_id),
        back_url: process.env.FRONT_ADMIN_BOOKING as string,
        auto_recurring: {
            ...recurringFrequency(isYearly),
            transaction_amount: Number(isYearly ? plan.price_yearly : plan.price_monthly),
            currency_id: SAAS_CURRENCY,
        },
    };
};

type PreapprovalBody = ReturnType<typeof preapprovalBody> & { status: 'pending' | 'authorized'; card_token_id?: string };

// Crea el Preapproval en MercadoPago; un error se registra y se lanza con el mensaje de quien llama.
const createPreapproval = async (subscription: SaaSSubscription, body: PreapprovalBody, failMessage: string, deviceId: string | null = null) => {
    try {
        return await retryOnRateLimit(() => preApprovalRequest({ timeout: PREAPPROVAL_TIMEOUT_MS, deviceId }).create({ body }));
    } catch (mpError: unknown) {
        logger.error(`[MP Preapproval] Error creando la suscripción (${body.status}) para subscription_id=${subscription.subscription_id}`, {
            status: readErrorProp(mpError, 'status'),
            message: toErrorMessage(mpError),
            cause: readErrorProp(mpError, 'cause'),
            apiResponse: readErrorProp(mpError, 'apiResponse'),
            requestSent: { payer_email: body.payer_email, auto_recurring: body.auto_recurring },
        });
        if (isRateLimited(mpError)) throw new ServiceUnavailableError('MercadoPago no respondió. Intenta de nuevo en unos segundos.');
        throw new BadRequestError(failMessage);
    }
};

/**
 * Preapproval pendiente: devuelve el link (`init_point`) donde el dueño autoriza su tarjeta.
 * MercadoPago cobra la primera cuota al autorizar y luego cada período.
 */
export const createPaymentLink = async (subscription: SaaSSubscription, plan: SaaSPlan, payerEmail: string): Promise<string> => {
    const body: PreapprovalBody = { ...preapprovalBody(subscription, plan, payerEmail), status: 'pending' };
    const response = await createPreapproval(subscription, body, 'No se pudo generar el link de pago con MercadoPago.');
    if (!response?.id || !response?.init_point) {
        throw new BadRequestError('MercadoPago no devolvió un link de pago válido.');
    }

    await SaaSSubscriptionRepository.update(subscription, {
        gateway_subscription_id: response.id,
        gateway_payer_email: body.payer_email,
        payment_link_expires_at: new Date(Date.now() + PAYMENT_LINK_DAYS * DAY_MS),
    });
    return response.init_point;
};

/**
 * Preapproval autorizado con la tarjeta tokenizada en el checkout: MercadoPago cobra la primera
 * cuota de inmediato y luego cada período. Devuelve el id del Preapproval.
 */
export const subscribeWithCard = async (subscription: SaaSSubscription, plan: SaaSPlan, payerEmail: string, card: PaymentCardInput): Promise<string> => {
    const body: PreapprovalBody = { ...preapprovalBody(subscription, plan, payerEmail), status: 'authorized', card_token_id: card.cardToken };
    const response = await createPreapproval(subscription, body, 'MercadoPago rechazó la tarjeta. Revisa los datos o usa otra tarjeta.', card.deviceId);
    if (!response?.id) throw new BadRequestError('MercadoPago no confirmó la suscripción.');

    await SaaSSubscriptionRepository.update(subscription, {
        gateway_subscription_id: response.id,
        gateway_payer_email: body.payer_email,
        gateway_card_brand: response.payment_method_id ? String(response.payment_method_id) : card.paymentMethodId,
        gateway_card_type: card.paymentTypeId,
        gateway_card_last_four: card.lastFour,
    });
    return response.id;
};

/**
 * Preapproval creado para la suscripción aunque su respuesta no haya llegado (timeout): se busca entre
 * los del pagador por `external_reference`. null si MercadoPago no lo tiene.
 */
export const findPreapprovalIdByReference = async (subscription: SaaSSubscription, payerEmail: string): Promise<string | null> => {
    const reference = String(subscription.subscription_id);
    const response = await new PreApproval(mpClient).search({ options: { payer_email: resolvePayerEmail(payerEmail), limit: 100 } });
    return response.results?.find((preapproval) => String(preapproval.external_reference) === reference)?.id ?? null;
};
