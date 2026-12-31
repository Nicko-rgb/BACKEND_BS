import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import logger from '../../../config/logger';
import { sellerPayments, sellerRefunds } from '../../../config/mercadopago';
import { BadRequestError } from '../../../shared/errors/CustomErrors';
import { readErrorProp, toErrorMessage } from '../../../shared/errors/errorUtils';
import { decrypt } from '../../../shared/utils/encryption';
import * as MercadoPagoCredentialRepository from '../../companys/repository/mercadoPagoCredential.repository';
import type { MercadoPagoCredential } from '../../companys/database/models';
import type { Booking, PaymentMovement } from '../database/models';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as HoldRepository from '../repository/holdBooking.repository';
import * as PaymentRepository from '../repository/paymentBooking.repository';
import { confirmFunded } from './bookingAdmin.service';
import { collectedState, sumCents, toCents } from '../utils/bookingPayments';
import { emitToSpaceDate, toBookingSlot, toHoldSlot } from '../utils/bookingSocket';
import { failedOutcome, rejectionMessage, toGatewayOutcome } from '../utils/gatewayPayments';
import type { GatewayOutcome } from '../interfaces/checkout.interface';

const REJECTED_REASON = 'Pago en línea rechazado';
// Un cobro sin respuesta se vuelve a consultar pasado este tiempo.
const STALE_MINUTES = 15;

const toClient = (credential: MercadoPagoCredential) => sellerPayments(decrypt(credential.access_token_encrypted));

const sucursalCredential = async (sucursalId: number) => {
    const credential = await MercadoPagoCredentialRepository.findBySucursalId(sucursalId);
    if (!credential) throw new BadRequestError('La sucursal no tiene Mercado Pago conectado');
    return credential;
};

// Pagos de Mercado Pago con la cuenta conectada a la sucursal.
export const sucursalPayments = async (sucursalId: number) => toClient(await sucursalCredential(sucursalId));

/** Reembolsa el total de un pago de Mercado Pago con la cuenta de la sucursal; lanza el motivo si Mercado Pago no lo acepta. */
export const refundPayment = async (sucursalId: number, gatewayPaymentId: string, idempotencyKey: string) => {
    const refunds = sellerRefunds(decrypt((await sucursalCredential(sucursalId)).access_token_encrypted));
    let status: string | undefined;
    try {
        ({ status } = await refunds.total({ payment_id: gatewayPaymentId, requestOptions: { idempotencyKey } }));
    } catch (error) {
        logger.warn(`[MP Reservas] Reembolso del pago ${gatewayPaymentId} fallido`, { message: readErrorProp(error, 'message'), cause: readErrorProp(error, 'cause') });
        throw new BadRequestError(`Mercado Pago no pudo reembolsar el pago: ${readErrorProp(error, 'message') || 'intenta de nuevo'}`);
    }
    logger.info(`[MP Reservas] Reembolso del pago ${gatewayPaymentId}: ${status}`);
    if (status === 'rejected' || status === 'cancelled') throw new BadRequestError('Mercado Pago rechazó el reembolso');
};

// Pago de Mercado Pago por la external_reference del cobro; null si no existe.
export const findByReference = async (payments: ReturnType<typeof sellerPayments>, reference: string) => {
    const { results } = await payments.search({ options: { external_reference: reference } });
    return results?.[0] ?? null;
};

// Borra los holds del cliente que se pisan con las reservas del pago: ya ocupan su horario.
const releaseClientHolds = async (bookings: Booking[], userId: number, transaction: Transaction) => {
    const holds = [];
    for (const booking of bookings) {
        holds.push(...await HoldRepository.findUserOverlapping(booking.space_id, userId, booking.booking_date, booking.start_time, booking.end_time, transaction));
    }
    if (holds.length > 0) await HoldRepository.destroyByIds(holds.map((hold) => hold.hold_id), transaction);
    return holds;
};

/**
 * Aplica el resultado de un cobro de Mercado Pago a su movimiento EN PROCESO (idempotente).
 * PAID: cobra y confirma las reservas que cubre. EN PROCESO: guarda el pago. Ambos liberan los holds del cliente.
 * FAILED: falla el cobro; si nació con las reservas (CHECKOUT) además las rechaza y anula el pago.
 */
export const settle = async (reference: string, outcome: GatewayOutcome) => {
    const result = await sequelize.transaction(async (transaction) => {
        const found = await PaymentRepository.findGatewayMovement(reference, transaction);
        const payment = found && await PaymentRepository.lockById(found.payment_id, transaction);
        if (!found || !payment) return null;
        const movement = await found.reload({ transaction });
        if (movement.status !== 'AWAITING_APPROVAL') return null;

        const gatewayFields = {
            payment_reference: outcome.gatewayPaymentId ?? movement.payment_reference,
            gateway_response: outcome.response ?? movement.gateway_response,
            comision_aplicada: outcome.fee,
        };
        const bookings = await BookingRepository.findWithSpaceByPaymentId(payment.payment_id, transaction);
        if (outcome.status === 'IN_PROCESS') {
            await PaymentRepository.updateMovement(movement, gatewayFields, transaction);
            return { status: outcome.status, bookings, holds: await releaseClientHolds(bookings, payment.user_id, transaction) };
        }
        if (outcome.status === 'FAILED') {
            await PaymentRepository.updateMovement(movement, { ...gatewayFields, status: 'FAILED', status_reason: rejectionMessage(outcome.detail) }, transaction);
            if (movement.origin === 'BALANCE') return { status: outcome.status, bookings: [], holds: [] };
            for (const booking of bookings) await BookingRepository.update(booking, { status: 'REJECTED', cancellation_reason: REJECTED_REASON }, transaction);
            await PaymentRepository.update(payment, { status: 'CANCELED', total_amount: '0.00' }, transaction);
            return { status: outcome.status, bookings, holds: [] };
        }

        await PaymentRepository.updateMovement(movement, { ...gatewayFields, status: 'PAID', payment_date: new Date() }, transaction);
        const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
        await PaymentRepository.update(payment, { status: collectedState(toCents(payment.total_amount), sumCents(movements, 'PAID')) }, transaction);
        await confirmFunded(payment.payment_id, null, transaction);
        return { status: outcome.status, bookings, holds: await releaseClientHolds(bookings, payment.user_id, transaction) };
    });

    if (!result) return;
    const spaceId = (spaceKey: number) => result.bookings.find((booking) => booking.space_id === spaceKey)!.space!.public_id;
    result.holds.forEach((hold) => emitToSpaceDate(spaceId(hold.space_id), hold.booking_date, 'hold:released', toHoldSlot(hold)));
    if (result.status === 'FAILED') {
        result.bookings.forEach((booking) => emitToSpaceDate(booking.space!.public_id, booking.booking_date, 'booking:released', toBookingSlot(booking)));
    }
    logger.info(`[MP Reservas] Cobro ${reference} → ${result.status}`);
};

// true si el user_id del aviso es una cuenta de Mercado Pago conectada a una sucursal.
export const isSucursalAccount = async (mpUserId: string) => Boolean(await MercadoPagoCredentialRepository.findByMpUserId(mpUserId));

// Aviso `payment` de una cuenta conectada: consulta el pago con su token y liquida el cobro de su reserva.
export const syncPayment = async (gatewayPaymentId: string, mpUserId: string) => {
    const credential = await MercadoPagoCredentialRepository.findByMpUserId(mpUserId);
    if (!credential) return;
    const payment = await toClient(credential).get({ id: gatewayPaymentId });
    logger.info(`[MP Reservas] Aviso del pago ${gatewayPaymentId} (cuenta ${mpUserId}): ${payment.status}`);
    if (!payment.external_reference) {
        logger.info(`[MP Reservas] Pago ${gatewayPaymentId} sin external_reference — ignorado`);
        return;
    }
    await settle(payment.external_reference, toGatewayOutcome(payment));
};

/**
 * Consulta a Mercado Pago un cobro EN PROCESO y lo liquida: por id si ya se conoce, si no por external_reference.
 * Solo si no hay id y la búsqueda no encuentra el pago, el cobro se da por fallido.
 */
const reconcileMovement = async (movement: PaymentMovement, sucursalId: number) => {
    const reference = movement.transaction_id!;
    const payments = await sucursalPayments(sucursalId);
    const found = movement.payment_reference
        ? await payments.get({ id: movement.payment_reference })
        : await findByReference(payments, reference);
    logger.info(`[MP Reservas] Consulta del cobro ${reference}: ${found ? `pago ${found.id} ${found.status}` : 'sin pago en Mercado Pago'}`);
    await settle(reference, found ? toGatewayOutcome(found) : failedOutcome(null));
};

/** Cobros EN PROCESO sin resolver hace más de 15 min: los consulta a Mercado Pago y los liquida. */
export const reconcileStale = async (): Promise<number> => {
    const movements = await PaymentRepository.findStaleGatewayMovements(new Date(Date.now() - STALE_MINUTES * 60000));
    for (const movement of movements) {
        const payment = await PaymentRepository.findById(movement.payment_id);
        if (!payment || !movement.transaction_id) continue;
        try {
            await reconcileMovement(movement, payment.sucursal_id);
        } catch (error: unknown) {
            logger.error(`[MP Reservas] No se pudo consultar el cobro ${movement.transaction_id}`, { error: toErrorMessage(error) });
        }
    }
    return movements.length;
};
