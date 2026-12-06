import { WebhookSignatureValidator, InvalidWebhookSignatureError } from 'mercadopago';
import sequelize from '../../../config/db';
import { PreApproval, client as mpClient, getAuthorizedPayment, getPaymentCard, searchAuthorizedPayments } from '../../../config/mercadopago';
import type { MpAuthorizedPayment } from '../../../config/mercadopago';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { notify } from '../../notificacions/service/notification.service';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { NotFoundError, UnauthorizedError } from '../../../shared/errors/CustomErrors';
import { markCanceled } from './subscriptionLifecycle.service';
import logger from '../../../config/logger';
import { readErrorProp } from '../../../shared/errors/errorUtils';
import type { Transaction } from 'sequelize';
import type { SaaSSubscription } from '../database/models';
import type { Company } from '../../companys/database/models';
import type { WebhookNotification } from '../interfaces/webhook.interface';

const addBillingPeriod = (start: Date, billingPeriod: string | null): Date => {
    const end = new Date(start);
    end.setMonth(end.getMonth() + (billingPeriod === 'yearly' ? 12 : 1));
    return end;
};

// Activa la empresa titular tras el primer cobro aprobado.
const activatePrimaryCompany = async (companyId: number, transaction: Transaction): Promise<Company | null> => {
    const company = await CompanyRepository.findByIdWithOwner(companyId);
    if (!company) return null;
    await CompanyRepository.update(company, { is_enabled: 'A' }, transaction);
    return company;
};

const notifyActivation = async (company: Company, planName: string) => {
    const owner = company.owner;
    if (!owner) return;
    await notify(NotificationEvents.COMPANY_REGISTERED, '[MP Webhook Activation]', {
        ownerId: owner.user_id,
        ownerEmail: owner.email ?? '',
        ownerName: `${owner.first_name} ${owner.last_name}`,
        companyId: company.company_id,
        companyName: company.name,
        planName,
        tenantId: company.tenant_id,
        createdBy: company.user_create,
    });
};

/**
 * Cobro aprobado: factura (una por cobro, idempotente), período extendido, tarjeta vigente y
 * suscripción ACTIVE. Con el primer cobro se activa la empresa titular.
 */
const registerApprovedCharge = async (subscription: SaaSSubscription, charge: MpAuthorizedPayment): Promise<void> => {
    const gatewayInvoiceId = String(charge.id);
    const companyId = subscription.subscriptionCompanies?.find((link) => link.is_primary)?.company_id;
    const plan = subscription.plan;
    if (!companyId || !plan) {
        logger.error(`[MP Webhook] Suscripción ${subscription.subscription_id} sin empresa titular o plan`);
        return;
    }

    const activated = await sequelize.transaction(async (transaction) => {
        const locked = await SaaSSubscriptionRepository.lockById(Number(subscription.subscription_id), transaction);
        if (!locked || await SaaSInvoiceRepository.findByGatewayInvoiceId(gatewayInvoiceId, transaction)) return undefined;

        const isFirstCharge = locked.status === 'PENDING';
        const periodStart = new Date(charge.debit_date ?? charge.date_created ?? Date.now());
        const periodEnd = addBillingPeriod(periodStart, locked.billing_period);
        const currentEnd = locked.current_period_end;
        const isLatestCharge = !currentEnd || periodEnd >= currentEnd;
        const card = isLatestCharge && charge.payment ? await getPaymentCard(String(charge.payment.id)) : null;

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
            currency: charge.currency_id,
            status: 'PAID',
            type: isFirstCharge ? 'INITIAL' : 'SELF_RENEWAL',
            gateway: 'MERCADOPAGO',
            gateway_invoice_id: gatewayInvoiceId,
            payer_email: locked.gateway_payer_email,
            paid_at: new Date(),
        }, transaction);

        await SaaSSubscriptionRepository.update(locked, {
            status: locked.status === 'CANCELED' ? 'CANCELED' : 'ACTIVE',
            is_effective: true,
            gateway_payment_id: charge.payment ? String(charge.payment.id) : locked.gateway_payment_id,
            current_period_start: isFirstCharge ? periodStart : locked.current_period_start,
            current_period_end: currentEnd && currentEnd > periodEnd ? currentEnd : periodEnd,
            ...(card && {
                gateway_card_brand: card.brand,
                gateway_card_type: card.type,
                gateway_card_last_four: card.lastFour,
            }),
        }, transaction);

        return isFirstCharge ? activatePrimaryCompany(Number(companyId), transaction) : null;
    });

    if (activated === undefined) return;
    logger.info(`[MP Webhook] Cobro ${gatewayInvoiceId} aprobado para la suscripción ${subscription.subscription_id}`);
    if (activated) await notifyActivation(activated, plan.name);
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
        logger.info(`[MP Webhook] Sin suscripción para el preapproval ${preapprovalId} — ignorado`);
        return;
    }

    const charges = await searchAuthorizedPayments(preapprovalId);
    for (const charge of charges.filter((item) => item.payment?.status === 'approved')) {
        await registerApprovedCharge(subscription, charge);
    }

    const isStopped = preapproval.status === 'paused' || preapproval.status === 'cancelled';
    if (isStopped && await markCanceled(subscription)) {
        logger.info(`[MP Webhook] Suscripción ${subscription.subscription_id} ${preapproval.status === 'paused' ? 'pausada' : 'cancelada'} desde MercadoPago — vigente hasta fin de período`);
    }
};

// Cobro recurrente: aprobado → factura; rechazado → PAST_DUE sin quitar la vigencia (MercadoPago reintenta).
const syncRecurringCharge = async (authorizedPaymentId: string): Promise<void> => {
    const charge = await getAuthorizedPayment(authorizedPaymentId);
    // Recién creado, MercadoPago puede no devolverlo aún: sin 2xx reintenta el aviso.
    if (!charge) throw new NotFoundError(`Cobro ${authorizedPaymentId} aún no disponible en MercadoPago`);

    const subscription = await SaaSSubscriptionRepository.findByPreapprovalId(charge.preapproval_id);
    if (!subscription) {
        logger.info(`[MP Webhook] Sin suscripción para el preapproval ${charge.preapproval_id} — ignorado`);
        return;
    }

    if (charge.payment?.status === 'approved') {
        await registerApprovedCharge(subscription, charge);
        return;
    }

    const isRejected = charge.payment?.status === 'rejected' || charge.status === 'recycling';
    if (isRejected && subscription.status === 'ACTIVE') {
        await SaaSSubscriptionRepository.update(subscription, { status: 'PAST_DUE' });
        logger.info(`[MP Webhook] Cobro ${authorizedPaymentId} rechazado — suscripción ${subscription.subscription_id} en PAST_DUE`);
        return;
    }

    logger.info(`[MP Webhook] Cobro ${authorizedPaymentId} en estado "${charge.status}" / pago "${charge.payment?.status}" — sin cambios`);
};

/**
 * Entrada del webhook: valida la firma (`MP_WEBHOOK_SECRET`) y despacha por tipo de aviso —
 * `subscription_preapproval` (estado de la suscripción) y `subscription_authorized_payment` (cada cobro).
 */
export const handleWebhook = async ({ dataId, type, xSignature, xRequestId }: WebhookNotification): Promise<void> => {
    try {
        WebhookSignatureValidator.validate({
            xSignature,
            xRequestId,
            dataId,
            secret: process.env.MP_WEBHOOK_SECRET as string,
        });
    } catch (err) {
        if (err instanceof InvalidWebhookSignatureError) {
            logger.warn(`[MP Webhook] Firma inválida (${err.reason}) — request-id: ${err.requestId}`);
            throw new UnauthorizedError('Firma de webhook inválida');
        }
        throw err;
    }

    if (!dataId) {
        logger.info('[MP Webhook] Notificación sin data.id — ignorada');
        return;
    }

    if (type === 'subscription_preapproval') return syncPreapproval(dataId);
    if (type === 'subscription_authorized_payment') return syncRecurringCharge(dataId);

    logger.info(`[MP Webhook] Evento ignorado: ${type}`);
};

// Sincronización manual de una suscripción ya cargada (soporte, o avisos que no se procesaron).
export const syncSubscription = async (preapprovalId: string): Promise<void> => syncPreapproval(preapprovalId);
