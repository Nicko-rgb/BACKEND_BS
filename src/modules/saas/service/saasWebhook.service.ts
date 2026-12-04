import { WebhookSignatureValidator, InvalidWebhookSignatureError } from 'mercadopago';
import sequelize from '../../../config/db';
import { PreApproval, client as mpClient, getAuthorizedPayment, searchAuthorizedPayments } from '../../../config/mercadopago';
import type { MpAuthorizedPayment } from '../../../config/mercadopago';
import * as SaaSSubscriptionRepository from '../repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../repository/saasInvoice.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import * as UserRepository from '../../users/repository/user.repository';
import { notify } from '../../notificacions/service/notification.service';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { invalidateUserAuthCache } from '../../../shared/utils/authorizationCache';
import { NotFoundError, UnauthorizedError } from '../../../shared/errors/CustomErrors';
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

// Habilita la empresa titular y su dueño tras el primer cobro aprobado.
const activatePrimaryCompany = async (companyId: number, transaction: Transaction): Promise<Company | null> => {
    const company = await CompanyRepository.findByIdWithOwner(companyId);
    if (!company) return null;
    await CompanyRepository.update(company, { is_enabled: 'A' }, transaction);
    if (company.owner) await UserRepository.update(company.owner, { is_enabled: true }, transaction);
    return company;
};

const notifyActivation = async (company: Company, planName: string) => {
    const owner = company.owner;
    if (!owner) return;
    await invalidateUserAuthCache(Number(owner.user_id));
    try {
        await notify(NotificationEvents.COMPANY_REGISTERED, '[MP Webhook]', {
            ownerId: Number(owner.user_id),
            ownerEmail: owner.email ?? '',
            ownerName: `${owner.first_name} ${owner.last_name}`,
            companyId: Number(company.company_id),
            companyName: company.name,
            planName,
            tenantId: company.tenant_id,
            createdBy: Number(company.user_create),
        });
    } catch (err) {
        logger.error(`[MP Webhook] No se pudo enviar el email de activación de la empresa ${company.company_id}`, { error: err });
    }
};

/**
 * Cobro aprobado: factura (una por cobro, idempotente), período extendido y suscripción ACTIVE.
 * Con el primer cobro se habilitan la empresa titular y su dueño.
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
            payer_email: locked.mp_payer_email,
            paid_at: new Date(),
        }, transaction);

        await SaaSSubscriptionRepository.update(locked, {
            status: locked.status === 'CANCELED' ? 'CANCELED' : 'ACTIVE',
            is_effective: true,
            mp_payment_id: charge.payment ? String(charge.payment.id) : locked.mp_payment_id,
            current_period_start: isFirstCharge ? periodStart : locked.current_period_start,
            current_period_end: currentEnd && currentEnd > periodEnd ? currentEnd : periodEnd,
        }, transaction);

        return isFirstCharge ? activatePrimaryCompany(Number(companyId), transaction) : null;
    });

    if (activated === undefined) return;
    logger.info(`[MP Webhook] Cobro ${gatewayInvoiceId} aprobado para la suscripción ${subscription.subscription_id}`);
    if (activated) await notifyActivation(activated, plan.name);
};

/**
 * Sincroniza una suscripción con MercadoPago: registra sus cobros aprobados (idempotente) y la
 * cancelación hecha en MercadoPago, que sigue vigente hasta fin de período.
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

    if (preapproval.status === 'cancelled' && subscription.status !== 'CANCELED') {
        await SaaSSubscriptionRepository.update(subscription, { status: 'CANCELED', cancel_at_period_end: true });
        logger.info(`[MP Webhook] Suscripción ${subscription.subscription_id} cancelada en MercadoPago`);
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
