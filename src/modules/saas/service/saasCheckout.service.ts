import { PreApproval, client as mpClient, isSandbox } from '../../../config/mercadopago';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import { BadRequestError, ServiceUnavailableError } from '../../../shared/errors/CustomErrors';
import logger from '../../../config/logger';
import { readErrorProp, toErrorMessage } from '../../../shared/errors/errorUtils';
import type { SaaSSubscription } from '../database/models';
import type { SaaSPlan } from '../database/models';

// Nombre que ve el dueño en el checkout y en el comprobante de MercadoPago.
const BRAND_NAME = 'Booking Sport';
// Los planes SaaS se cobran siempre en soles, sin importar el país de la empresa.
export const SAAS_CURRENCY = 'PEN';
export const PAYMENT_LINK_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

// MercadoPago no tiene `frequency_type: 'years'`: el plan anual se cobra cada 12 meses.
const billingPeriodToRecurring = (billingPeriod: string) => (
    billingPeriod === 'yearly' ? { frequency: 12, frequency_type: 'months' } : { frequency: 1, frequency_type: 'months' }
);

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

/**
 * Crea la suscripción recurrente (Preapproval) en estado pending y devuelve el link (`init_point`)
 * donde el dueño autoriza su tarjeta. MercadoPago cobra la primera cuota al autorizar y luego cada período.
 */
export const createPaymentLink = async (
    subscription: SaaSSubscription,
    plan: SaaSPlan,
    billingPeriod: string,
    payerEmail: string
): Promise<string> => {
    const autoRecurring = {
        ...billingPeriodToRecurring(billingPeriod),
        transaction_amount: Number(billingPeriod === 'yearly' ? plan.price_yearly : plan.price_monthly),
        currency_id: SAAS_CURRENCY,
    };
    const mpPayerEmail = resolvePayerEmail(payerEmail);

    let response;
    try {
        response = await retryOnRateLimit(() => new PreApproval(mpClient).create({
            body: {
                reason: `Suscripción a ${BRAND_NAME} ${plan.name} — ${billingPeriod === 'yearly' ? 'Anual' : 'Mensual'}`,
                payer_email: mpPayerEmail,
                external_reference: String(subscription.subscription_id),
                back_url: process.env.FRONT_ADMIN_BOOKING as string,
                auto_recurring: autoRecurring,
                status: 'pending',
            },
        }));
    } catch (mpError: unknown) {
        logger.error(`[MP Preapproval] Error creando link de pago para subscription_id=${subscription.subscription_id}`, {
            status: readErrorProp(mpError, 'status'),
            message: toErrorMessage(mpError),
            cause: readErrorProp(mpError, 'cause'),
            apiResponse: readErrorProp(mpError, 'apiResponse'),
            requestSent: { payer_email: mpPayerEmail, auto_recurring: autoRecurring },
        });
        if (isRateLimited(mpError)) throw new ServiceUnavailableError('MercadoPago no respondió. Intenta de nuevo en unos segundos.');
        throw new BadRequestError('No se pudo generar el link de pago con MercadoPago.');
    }

    if (!response?.id || !response?.init_point) {
        throw new BadRequestError('MercadoPago no devolvió un link de pago válido.');
    }

    await SaaSSubscriptionRepository.update(subscription, {
        gateway_subscription_id: response.id,
        gateway_payer_email: mpPayerEmail,
        payment_link_expires_at: new Date(Date.now() + PAYMENT_LINK_DAYS * DAY_MS),
    });

    return response.init_point;
};
