import { WebhookSignatureValidator, InvalidWebhookSignatureError } from 'mercadopago';
import sequelize from '../../../config/db';
import { Payment, PreApproval, client as mpClient, getAuthorizedPayment, getPaymentDetails, searchAuthorizedPayments } from '../../../config/mercadopago';
import type { MpAuthorizedPayment } from '../../../config/mercadopago';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { NotFoundError, UnauthorizedError } from '../../../shared/errors/CustomErrors';
import { closeOnGateway, markCanceled, notifyCompanyActivated, notifyPaymentReversed, notifySubscriptionNotice } from './subscriptionLifecycle.service';
import { SAAS_CURRENCY } from './saasCheckout.service';
import logger from '../../../config/logger';
import { readErrorProp } from '../../../shared/errors/errorUtils';
import type { Transaction } from 'sequelize';
import type { SaaSSubscription } from '../database/models';
import type { Company } from '../../companys/database/models';
import { removeAccount } from '../../companys/service/mercadoPagoConnection.service';
import * as BookingGatewayService from '../../bookings/service/bookingGateway.service';
import type { WebhookNotification } from '../interfaces/webhook.interface';

const DAY_MS = 24 * 60 * 60 * 1000;
// Diferencia máxima aceptada entre el próximo cobro de MercadoPago y el fin de período calculado.
const NEXT_PAYMENT_TOLERANCE_MS = 7 * DAY_MS;

// Suma uno o doce meses; si el día no existe en el mes destino usa su último día (31 ene → 28 feb).
const addBillingPeriod = (start: Date, billingPeriod: string | null): Date => {
    const end = new Date(start);
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + (billingPeriod === 'yearly' ? 12 : 1));
    const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
    end.setUTCDate(Math.min(start.getUTCDate(), lastDay));
    return end;
};

// Fin del período: el próximo cobro programado en MercadoPago, o el calculado si no coincide con este ciclo.
const resolvePeriodEnd = (periodStart: Date, billingPeriod: string | null, nextPaymentDate: Date | null): Date => {
    const computedEnd = addBillingPeriod(periodStart, billingPeriod);
    const isSameCycle = nextPaymentDate && Math.abs(nextPaymentDate.getTime() - computedEnd.getTime()) <= NEXT_PAYMENT_TOLERANCE_MS;
    return isSameCycle ? nextPaymentDate : computedEnd;
};

const toDate = (value: string | null | undefined): Date | null => (value ? new Date(value) : null);

// Activa la empresa titular tras el primer cobro aprobado.
const activatePrimaryCompany = async (companyId: number, transaction: Transaction): Promise<Company | null> => {
    const company = await CompanyRepository.findByIdWithOwner(companyId);
    if (!company) return null;
    await CompanyRepository.update(company, { is_enabled: 'A' }, transaction);
    return company;
};

const notifyActivation = async (company: Company, planName: string) => {
    if (company.owner) await notifyCompanyActivated({ company, owner: company.owner, planName, createdBy: company.user_create });
};

/**
 * Cobro aprobado: factura (una por cobro, idempotente), período hasta el próximo cobro de MercadoPago y suscripción ACTIVE.
 * El primer cobro activa la empresa; una nueva suscripción o un pago atrasado avisan que volvió el acceso.
 */
const registerApprovedCharge = async (subscription: SaaSSubscription, charge: MpAuthorizedPayment, nextPaymentDate: Date | null): Promise<void> => {
    const gatewayInvoiceId = String(charge.id);
    const companyId = subscription.subscriptionCompanies?.find((link) => link.is_primary)?.company_id;
    const plan = subscription.plan;
    if (!companyId || !plan) {
        logger.error(`[MP Webhook] Suscripción ${subscription.subscription_id} sin empresa titular o plan`);
        return;
    }
    if (charge.currency_id !== SAAS_CURRENCY) {
        logger.error(`[MP Webhook] Cobro ${gatewayInvoiceId} en ${charge.currency_id}, se esperaba ${SAAS_CURRENCY} — no registrado`);
        return;
    }

    const registered = await sequelize.transaction(async (transaction) => {
        const locked = await SaaSSubscriptionRepository.lockById(Number(subscription.subscription_id), transaction);
        if (!locked || await SaaSInvoiceRepository.findByGatewayInvoiceId(gatewayInvoiceId, transaction)) return null;

        const isFirstCharge = locked.status === 'PENDING';
        const isResubscription = isFirstCharge && await SaaSInvoiceRepository.existsBySubscriptionId(Number(locked.subscription_id), transaction);
        const isRecovered = locked.status === 'PAST_DUE' || isResubscription;
        const periodStart = new Date(charge.debit_date ?? charge.date_created ?? Date.now());
        const currentStart = locked.current_period_start;
        const currentEnd = locked.current_period_end;
        const isLatestCharge = !currentStart || periodStart >= currentStart;
        const periodEnd = resolvePeriodEnd(periodStart, locked.billing_period, isLatestCharge ? nextPaymentDate : null);
        const payment = charge.payment ? await getPaymentDetails(String(charge.payment.id)) : null;
        const card = isLatestCharge ? payment?.card : null;

        await SaaSInvoiceRepository.create({
            subscription_id: Number(locked.subscription_id),
            company_id: Number(companyId),
            plan_id: Number(plan.plan_id),
            plan_name: plan.name,
            plan_code: plan.code,
            billing_period: locked.billing_period ?? 'monthly',
            period_start: periodStart,
            period_end: periodEnd,
            amount: String(charge.transaction_amount),
            gateway_fee: String(payment?.fee ?? 0),
            currency: SAAS_CURRENCY,
            status: 'PAID',
            type: isResubscription ? 'RESUBSCRIPTION' : isFirstCharge ? 'INITIAL' : 'SELF_RENEWAL',
            gateway: 'MERCADOPAGO',
            gateway_invoice_id: gatewayInvoiceId,
            gateway_payment_id: charge.payment ? String(charge.payment.id) : null,
            payer_email: locked.gateway_payer_email,
            paid_at: new Date(),
        }, transaction);

        await SaaSSubscriptionRepository.update(locked, {
            status: locked.status === 'CANCELED' ? 'CANCELED' : 'ACTIVE',
            is_effective: true,
            gateway_payment_id: charge.payment ? String(charge.payment.id) : locked.gateway_payment_id,
            current_period_start: isLatestCharge ? periodStart : currentStart,
            current_period_end: isLatestCharge || !currentEnd ? periodEnd : currentEnd,
            ...(isFirstCharge && { payment_link_expires_at: null }),
            ...(card && {
                gateway_card_brand: card.brand,
                gateway_card_type: card.type,
                gateway_card_last_four: card.lastFour,
            }),
        }, transaction);

        const activatedCompany = isFirstCharge && !isResubscription ? await activatePrimaryCompany(Number(companyId), transaction) : null;
        return { activatedCompany, isRecovered };
    });

    if (!registered) return;
    logger.info(`[MP Webhook] Cobro ${gatewayInvoiceId} aprobado para la suscripción ${subscription.subscription_id}`);
    if (registered.activatedCompany) await notifyActivation(registered.activatedCompany, plan.name);
    if (registered.isRecovered) {
        const recovered = await SaaSSubscriptionRepository.findWithPlanById(Number(subscription.subscription_id));
        if (recovered) await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_PAYMENT_RECOVERED, recovered);
    }
};

/**
 * Sincroniza una suscripción con MercadoPago: registra sus cobros aprobados (idempotente) y la
 * pausa o cancelación hecha en MercadoPago, que sigue vigente hasta fin de período.
 */
const syncPreapproval = async (preapprovalId: string): Promise<void> => {
    let preapproval;
    try {
        preapproval = await new PreApproval(mpClient).get({ id: preapprovalId });
    } catch (err: unknown) {
        logger.info(`[MP Webhook] Preapproval ${preapprovalId} no encontrado en MercadoPago — ignorado`, { status: readErrorProp(err, 'status') });
        return;
    }

    const subscription = await SaaSSubscriptionRepository.findByPreapprovalId(preapprovalId);
    if (!subscription) {
        logger.error(`[MP Webhook] Aviso subscription_preapproval sin suscripción para el preapproval ${preapprovalId} — revisar y usar /sync`);
        return;
    }

    const nextPaymentDate = toDate(preapproval.next_payment_date);
    const charges = await searchAuthorizedPayments(preapprovalId);
    for (const charge of charges.filter((item) => item.payment?.status === 'approved')) {
        await registerApprovedCharge(subscription, charge, nextPaymentDate);
    }

    const isStopped = preapproval.status === 'paused' || preapproval.status === 'cancelled';
    if (isStopped && await markCanceled(subscription)) {
        logger.info(`[MP Webhook] Suscripción ${subscription.subscription_id} ${preapproval.status === 'paused' ? 'pausada' : 'cancelada'} desde MercadoPago — vigente hasta fin de período`);
    }
};

const CHARGE_RETRY_DELAYS_MS = [2000, 3000, 5000];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Cobro recién creado: MercadoPago puede tardar unos segundos en devolverlo, se reintenta antes de rendirse.
const fetchAuthorizedPayment = async (authorizedPaymentId: string): Promise<MpAuthorizedPayment | null> => {
    let charge = await getAuthorizedPayment(authorizedPaymentId);
    for (const delay of CHARGE_RETRY_DELAYS_MS) {
        if (charge) return charge;
        await wait(delay);
        charge = await getAuthorizedPayment(authorizedPaymentId);
    }
    return charge;
};

// Cobro recurrente: aprobado → factura; rechazado → PAST_DUE sin quitar la vigencia y aviso al dueño (MercadoPago reintenta).
const syncRecurringCharge = async (authorizedPaymentId: string): Promise<void> => {
    const charge = await fetchAuthorizedPayment(authorizedPaymentId);
    // Sin 2xx MercadoPago reintenta el aviso más tarde.
    if (!charge) throw new NotFoundError(`Cobro ${authorizedPaymentId} aún no disponible en MercadoPago`);

    const subscription = await SaaSSubscriptionRepository.findByPreapprovalId(charge.preapproval_id);
    if (!subscription) {
        logger.error(`[MP Webhook] Cobro ${authorizedPaymentId} (pago "${charge.payment?.status}") sin suscripción para el preapproval ${charge.preapproval_id} — revisar y usar /sync`);
        return;
    }

    if (charge.payment?.status === 'approved') {
        const preapproval = await new PreApproval(mpClient).get({ id: charge.preapproval_id });
        await registerApprovedCharge(subscription, charge, toDate(preapproval.next_payment_date));
        return;
    }

    const isRejected = charge.payment?.status === 'rejected' || charge.status === 'recycling';
    if (isRejected && subscription.status === 'ACTIVE') {
        await SaaSSubscriptionRepository.update(subscription, { status: 'PAST_DUE' });
        logger.info(`[MP Webhook] Cobro ${authorizedPaymentId} rechazado — suscripción ${subscription.subscription_id} en PAST_DUE`);
        await notifySubscriptionNotice(NotificationEvents.SUBSCRIPTION_PAYMENT_FAILED, subscription);
        return;
    }

    logger.info(`[MP Webhook] Cobro ${authorizedPaymentId} en estado "${charge.status}" / pago "${charge.payment?.status}" — sin cambios`);
};

const REVERSED_INVOICE_STATUS: Record<string, string> = { refunded: 'REFUNDED', charged_back: 'CHARGED_BACK' };

const formatAmount = (amount: string, currency: string) => new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(Number(amount));

/**
 * Pago reembolsado o con contracargo: anula su factura y, si pagaba el período actual, quita la vigencia
 * (PAST_DUE hasta el próximo cobro aprobado; si estaba cancelada, la cierra en MercadoPago) y avisa al dueño.
 */
const syncPaymentReversal = async (paymentId: string): Promise<void> => {
    const invoice = await SaaSInvoiceRepository.findByGatewayPaymentId(paymentId);
    if (!invoice) return;
    const payment = await new Payment(mpClient).get({ id: paymentId });
    const reversedStatus = REVERSED_INVOICE_STATUS[payment.status ?? ''];
    if (!reversedStatus || invoice.status === reversedStatus) return;

    const revoked = await sequelize.transaction(async (transaction) => {
        const subscription = await SaaSSubscriptionRepository.lockById(Number(invoice.subscription_id), transaction);
        await SaaSInvoiceRepository.update(invoice, { status: reversedStatus }, transaction);
        const paysCurrentPeriod = subscription?.is_effective && subscription.current_period_start?.getTime() === invoice.period_start.getTime();
        if (!subscription || !paysCurrentPeriod) return null;
        await SaaSSubscriptionRepository.update(subscription, {
            is_effective: false,
            status: subscription.status === 'CANCELED' ? 'CANCELED' : 'PAST_DUE',
        }, transaction);
        return subscription;
    });

    logger.warn(`[MP Webhook] Pago ${paymentId} ${payment.status} — factura ${invoice.invoice_id} en ${reversedStatus}${revoked ? `, suscripción ${revoked.subscription_id} sin vigencia` : ''}`);
    if (revoked?.status === 'CANCELED') await closeOnGateway(revoked);

    const subscription = await SaaSSubscriptionRepository.findWithPlanById(Number(invoice.subscription_id));
    if (!subscription) return;
    await notifyPaymentReversed(subscription, {
        amount: formatAmount(invoice.amount, invoice.currency),
        isChargeback: reversedStatus === 'CHARGED_BACK',
        access: !revoked ? 'KEPT' : revoked.status === 'CANCELED' ? 'ENDED' : 'SUSPENDED',
    });
};

// Claves de MP_WEBHOOK_SECRET separadas por coma: en preproducción, la de prueba y la productiva.
const WEBHOOK_SECRETS = (process.env.MP_WEBHOOK_SECRET ?? '').split(',').map((secret) => secret.trim()).filter(Boolean);

// Valida la firma con cada clave; lanza el error de la última si ninguna coincide.
const validateSignature = ({ xSignature, xRequestId, dataId }: WebhookNotification, secrets = WEBHOOK_SECRETS): void => {
    const [secret, ...rest] = secrets;
    try {
        WebhookSignatureValidator.validate({ xSignature, xRequestId, dataId, secret });
    } catch (err) {
        if (err instanceof InvalidWebhookSignatureError && rest.length > 0) return validateSignature({ xSignature, xRequestId, dataId }, rest);
        throw err;
    }
};

/**
 * Entrada del webhook: valida la firma (`MP_WEBHOOK_SECRET`) y despacha por tipo de aviso —
 * `subscription_preapproval` (estado), `subscription_authorized_payment` (cada cobro),
 * `payment` (cobro de una reserva si `user_id` es una cuenta conectada a una sucursal; si no, reembolsos y contracargos
 * de la plataforma) y `mp-connect` (la cuenta de una sucursal retiró la autorización).
 */
export const handleWebhook = async ({ dataId, type, action, userId, xSignature, xRequestId }: WebhookNotification): Promise<void> => {
    try {
        validateSignature({ dataId, type, action, userId, xSignature, xRequestId });
    } catch (err) {
        if (err instanceof InvalidWebhookSignatureError) {
            logger.warn(`[MP Webhook] Firma inválida (${err.reason}) — request-id: ${err.requestId}`);
            throw new UnauthorizedError('Firma de webhook inválida');
        }
        throw err;
    }

    if (type === 'mp-connect' && action === 'application.deauthorized' && userId) return removeAccount(String(userId));

    if (!dataId) {
        logger.info('[MP Webhook] Notificación sin data.id — ignorada');
        return;
    }

    if (type === 'subscription_preapproval') return syncPreapproval(dataId);
    if (type === 'subscription_authorized_payment') return syncRecurringCharge(dataId);
    if (type === 'payment' && userId && await BookingGatewayService.isSucursalAccount(String(userId))) {
        return BookingGatewayService.syncPayment(dataId, String(userId));
    }
    if (type === 'payment') return syncPaymentReversal(dataId);

    logger.info(`[MP Webhook] Evento ignorado: ${type}`);
};

// Sincronización manual de una suscripción ya cargada (soporte, o avisos que no se procesaron).
export const syncSubscription = async (preapprovalId: string): Promise<void> => syncPreapproval(preapprovalId);
