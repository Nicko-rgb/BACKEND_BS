import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as PaymentRepository from '../repository/paymentBooking.repository';
import * as RecursosBookingRepository from '../repository/recursosBooking.repository';
import * as SpaceRepository from '../../companys/repository/space.repository';
import * as SucursalConfigRepository from '../../companys/repository/sucursalConfig.repository';
import { resolveSpaceByIdForUser, resolveSpaceForUser } from '../../companys/service/entityResolver.service';
import * as UserManageBookingService from '../../users/service/userManageBooking.service';
import { assertNoActiveHold, assertSlotAvailable } from './bookingSlot.service';
import * as BookingGatewayService from './bookingGateway.service';
import { ACTIVE_BOOKING_STATUSES, PAYABLE_BOOKING_STATUSES } from '../interfaces/booking.interface';
import type {
    AdminBookingStatus, BookingStatus, CreateManualBookingInput, RegisterBookingPaymentInput, ReturnSurplusInput, PaymentChannel, MovementOrigin,
    RescheduleBookingInput, UpdateBookingStatusInput, UpdateMovementStatusInput,
} from '../interfaces/booking.interface';
import type { Booking, PaymentBooking } from '../database/models';
import type { AdminOccupancyQuery } from '../interfaces/recursosBooking.interface';
import { assertDuration, hasPassed, toMinutes } from '../utils/bookingTime';
import { assertMarkTime, assertTransition } from '../utils/bookingStatus';
import { emitToSpaceDate, toBookingSlot } from '../utils/bookingSocket';
import { assertClosedCovered, assertMinDeposit, assertRejectable, fundedPendingIds, collectedState, fromCents, planCollection, planInitialCollection, planPriceChange, planRelease, sumCents, toCents } from '../utils/bookingPayments';
import type { CollectionPlan, CoverageAmounts } from '../utils/bookingPayments';

const NO_SHOW_REASON = 'Liberada automáticamente: el cliente no llegó a tiempo';

const STATUS_PERMISSIONS: Record<AdminBookingStatus, string> = {
    CONFIRMED: 'booking.confirm', COMPLETED: 'booking.confirm', NO_SHOW: 'booking.confirm', REJECTED: 'booking.cancel',
};

// system.full_access cubre cualquier permiso.
const hasPermission = (user: AuthenticatedUser, permission: string): boolean =>
    user.permissions.includes('system.full_access') || user.permissions.includes(permission);

const assertPermission = (user: AuthenticatedUser, permission: string): void => {
    if (!hasPermission(user, permission)) {
        throw new ForbiddenError('No tienes los permisos necesarios para esta acción', { required: [permission] }, 'PERMISSION_DENIED');
    }
};

// País de la sucursal: moneda, tipos de pago habilitados y zona horaria.
const findCountry = async (sucursalId: number, transaction: Transaction) => {
    const sucursal = await BookingRepository.findSucursal(sucursalId, transaction);
    if (!sucursal?.parent_company_id || !sucursal.country) throw new NotFoundError('Sucursal o país no encontrado');
    return sucursal.country;
};

// Tipo de pago habilitado en el país de la sucursal.
const findPaymentType = async (paymentTypeId: number, countryId: number, transaction: Transaction) => {
    const paymentType = await PaymentRepository.findEnabledType(paymentTypeId, countryId, transaction);
    if (!paymentType) throw new BadRequestError('El tipo de pago no está disponible en el país de la sucursal');
    return paymentType;
};

// Registra el dinero recibido por el usuario.
const collect = (paymentId: number, paymentTypeId: number, channel: PaymentChannel, origin: MovementOrigin, { cents }: CollectionPlan, user: AuthenticatedUser, transaction: Transaction) =>
    PaymentRepository.createMovement({
        payment_id: paymentId, payment_type_id: paymentTypeId, channel, origin,
        amount: fromCents(cents), status: 'PAID', payment_date: new Date(),
        received_by: user.user_id, user_create: user.user_id,
    }, transaction);

const loadBookingDetails = async (bookingId: number, transaction: Transaction) => {
    const booking = await BookingRepository.findByIdWithDetails(bookingId, transaction);
    if (!booking) throw new NotFoundError('Reserva no encontrada');
    return booking;
};

// Reserva con su pago bloqueado: serializa cobros, confirmaciones y cancelaciones.
const lockBooking = async (bookingPublicId: string, user: AuthenticatedUser, transaction: Transaction) => {
    const booking = await BookingRepository.findByPublicId(bookingPublicId, transaction);
    if (!booking) throw new NotFoundError('Reserva no encontrada');

    const space = await resolveSpaceByIdForUser(booking.space_id, user);
    const payment = await PaymentRepository.lockById(booking.payment_id, transaction);
    if (!payment) throw new NotFoundError('Pago no encontrado');
    await booking.reload({ transaction });
    return { booking, space, payment };
};

/** Lo cobrado debe cubrir las reservas cerradas del pago con el cambio aplicado: una reserva con otro estado o precio, o un reembolso. */
const assertCoverage = async (
    payment: PaymentBooking,
    change: { booking?: { id: number; status: BookingStatus; totalAmount: string | number }; refundCents?: number; startedIn?: string },
    message: (amounts: CoverageAmounts) => string,
    transaction: Transaction,
) => {
    const bookings = await BookingRepository.findByPaymentId(payment.payment_id, transaction);
    const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
    const isStarted = (booking: Booking) => !!change.startedIn && (ACTIVE_BOOKING_STATUSES as readonly string[]).includes(booking.status)
        && hasPassed(booking.booking_date, booking.start_time, change.startedIn);
    const next = bookings.map((booking) => (booking.booking_id === change.booking?.id
        ? { booking_id: booking.booking_id, status: change.booking.status, total_amount: change.booking.totalAmount }
        : { booking_id: booking.booking_id, status: booking.status, total_amount: booking.total_amount, started: isStarted(booking) }));
    assertClosedCovered(next, sumCents(movements, 'PAID') - (change.refundCents ?? 0), payment.moneda, message);
};

const MARK_COVERAGE_MESSAGES = {
    COMPLETED: ({ missing }: CoverageAmounts) => `No se puede completar la reserva: falta cobrar ${missing}. Registra el pago primero.`,
    NO_SHOW: ({ missing }: CoverageAmounts) => `No se puede marcar como no asistida: falta cobrar ${missing}. Registra el pago primero.`,
};

// Confirma las reservas pendientes del pago que reciben parte de lo cobrado, empezando por la más cercana.
export const confirmFunded = async (paymentId: number, userId: number | null, transaction: Transaction) => {
    const bookings = await BookingRepository.findByPaymentId(paymentId, transaction);
    const movements = await PaymentRepository.findMovements(paymentId, transaction);
    const funded = fundedPendingIds(bookings, sumCents(movements, 'PAID'));
    if (funded.length === 0) return;
    await BookingRepository.confirmPendingByIds(funded, userId, transaction);
    const confirmed = (await BookingRepository.findWithSpaceByPaymentId(paymentId, transaction)).filter((item) => funded.includes(item.booking_id));
    transaction.afterCommit(() => confirmed.forEach((item) => emitToSpaceDate(item.space!.public_id, item.booking_date, 'booking:updated', toBookingSlot(item))));
};

// Libera la reserva y resta su precio del pago; los cobros se conservan y pueden confirmar a las siguientes.
const releaseLocked = async (
    booking: Booking, payment: PaymentBooking, status: 'REJECTED' | 'CANCELED', reason: string | null, userId: number | null, transaction: Transaction,
) => {
    await BookingRepository.update(booking, { status, cancellation_reason: reason, user_update: userId }, transaction);
    const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
    const keptBookings = await BookingRepository.countOccupyingByPaymentId(payment.payment_id, transaction);
    const release = planRelease(payment.total_amount, booking.total_amount, movements, keptBookings > 0);
    await PaymentRepository.update(payment, { total_amount: release.totalAmount, status: release.status, user_update: userId }, transaction);
    await confirmFunded(payment.payment_id, userId, transaction);
};

/**
 * Reserva manual por administrador: exige `booking.create` y `payment.create`; cliente, pago y reserva se confirman o revierten juntos.
 * Registra un movimiento solo si se cobró dinero (DEPOSIT o PAID), que exige `payment.confirmed`.
 */
export const create = async (spacePublicId: string, data: CreateManualBookingInput, user: AuthenticatedUser) => {
    assertPermission(user, 'booking.create');
    assertPermission(user, 'payment.create');
    if (data.payment_status !== 'PENDING' && !hasPermission(user, 'payment.confirmed')) {
        throw new ForbiddenError('No tienes permiso para registrar pagos recibidos', { required: ['payment.confirmed'] });
    }
    // Valida el adelanto antes de tocar la BD.
    const collection = planInitialCollection(data.payment_status, data.total_amount, data.deposit_amount);

    const created = await sequelize.transaction(async (transaction) => {
        // Serializa las altas manuales del espacio y sus cambios de horario.
        const space = await resolveSpaceForUser(spacePublicId, user, transaction);
        const country = await findCountry(space.sucursal_id, transaction);
        if (data.payment_status === 'DEPOSIT') {
            const config = await SucursalConfigRepository.findBySucursalId(space.sucursal_id, transaction);
            assertMinDeposit(toCents(data.total_amount), collection!.cents, config?.min_deposit_percent ?? null, country.iso_currency);
        }

        const slot = { date: data.booking_date, startTime: data.start_time, endTime: data.end_time };
        assertDuration(toMinutes(slot.startTime), toMinutes(slot.endTime), space.minimum_booking_minutes, space.maximum_booking_minutes);
        await assertSlotAvailable(space, country.time_zone, slot, transaction);
        await assertNoActiveHold(space, slot, transaction);

        const { client } = await UserManageBookingService.createBookingClient(data.client, country.country_id, user, transaction);
        const totalAmount = data.total_amount.toFixed(2);
        const payment = await PaymentRepository.create({
            tenant_id: space.tenant_id, sucursal_id: space.sucursal_id, user_id: client.user_id,
            total_amount: totalAmount, moneda: country.iso_currency,
            status: collection?.state ?? 'PENDING',
            user_create: user.user_id, user_update: null,
        }, transaction);

        if (collection) {
            const paymentType = await findPaymentType(data.payment_type_id!, country.country_id, transaction);
            await collect(payment.payment_id, paymentType.payment_type_id, data.channel!, 'CHECKOUT', collection, user, transaction);
        }

        const booking = await BookingRepository.create({
            payment_id: payment.payment_id, space_id: space.space_id,
            booking_date: data.booking_date, start_time: `${data.start_time}:00`, end_time: `${data.end_time}:00`,
            status: 'CONFIRMED', total_amount: totalAmount, notes: data.notes?.trim() || null,
            cancellation_reason: null, user_update: null,
        }, transaction);

        return loadBookingDetails(booking.booking_id, transaction);
    });

    emitToSpaceDate(spacePublicId, created.booking_date, 'booking:created', toBookingSlot(created));
    return created;
};

// Cobro posterior del pago, total o parcial: agrega un movimiento y confirma las reservas pendientes que alcanza a cubrir.
export const registerPayment = async (bookingPublicId: string, data: RegisterBookingPaymentInput, user: AuthenticatedUser) => {
    return await sequelize.transaction(async (transaction) => {
        const { booking, space, payment } = await lockBooking(bookingPublicId, user, transaction);
        if (!(PAYABLE_BOOKING_STATUSES as readonly string[]).includes(booking.status)) {
            throw new BadRequestError('Solo se pueden registrar pagos en reservas vigentes o completadas');
        }

        const country = await findCountry(space.sucursal_id, transaction);
        const paymentType = await findPaymentType(data.payment_type_id, country.country_id, transaction);

        const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
        const collection = planCollection(toCents(payment.total_amount), sumCents(movements, 'PAID'), toCents(data.amount), sumCents(movements, 'AWAITING_APPROVAL'));

        await collect(payment.payment_id, paymentType.payment_type_id, data.channel, 'BALANCE', collection, user, transaction);
        await PaymentRepository.update(payment, { status: collection.state, user_update: user.user_id }, transaction);
        await confirmFunded(payment.payment_id, user.user_id, transaction);

        return loadBookingDetails(booking.booking_id, transaction);
    });
};

// Devuelve todo lo cobrado de más sobre el total del pago, como un movimiento de salida.
export const returnSurplus = async (bookingPublicId: string, data: ReturnSurplusInput, user: AuthenticatedUser) => {
    return await sequelize.transaction(async (transaction) => {
        const { booking, space, payment } = await lockBooking(bookingPublicId, user, transaction);
        const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
        const totalCents = toCents(payment.total_amount);
        const surplusCents = sumCents(movements, 'PAID') - totalCents;
        if (surplusCents <= 0) throw new BadRequestError('El pago no tiene dinero sobrante para devolver');

        const country = await findCountry(space.sucursal_id, transaction);
        const paymentType = await findPaymentType(data.payment_type_id, country.country_id, transaction);
        await PaymentRepository.createMovement({
            payment_id: payment.payment_id, payment_type_id: paymentType.payment_type_id, channel: data.channel, origin: 'BALANCE', direction: 'OUT',
            amount: fromCents(surplusCents), status: 'PAID', status_reason: data.reason?.trim() || null, payment_date: new Date(),
            received_by: user.user_id, user_create: user.user_id,
        }, transaction);
        if (payment.status !== 'CANCELED') await PaymentRepository.update(payment, { status: 'PAID', user_update: user.user_id }, transaction);

        return loadBookingDetails(booking.booking_id, transaction);
    });
};

/**
 * Confirma, completa (tras la hora de fin), marca no asistida (tras la hora de inicio) o rechaza una reserva.
 * El rechazo libera su horario y resta su precio del pago.
 */
export const updateStatus = async (bookingPublicId: string, { status, reason }: UpdateBookingStatusInput, user: AuthenticatedUser) => {
    assertPermission(user, STATUS_PERMISSIONS[status]);

    const { updated, spacePublicId } = await sequelize.transaction(async (transaction) => {
        const { booking, space, payment } = await lockBooking(bookingPublicId, user, transaction);
        assertTransition(booking.status, status);

        if (status === 'REJECTED') {
            const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
            const keptBookings = await BookingRepository.countOccupyingByPaymentId(payment.payment_id, transaction);
            assertRejectable(payment.total_amount, booking.total_amount, movements, keptBookings - 1, payment.moneda);
            await releaseLocked(booking, payment, status, reason?.trim() || null, user.user_id, transaction);
        } else {
            if (status !== 'CONFIRMED') {
                assertMarkTime(status, booking, (await findCountry(space.sucursal_id, transaction)).time_zone);
                await assertCoverage(payment, { booking: { id: booking.booking_id, status, totalAmount: booking.total_amount } }, MARK_COVERAGE_MESSAGES[status], transaction);
            }
            await BookingRepository.update(booking, { status, user_update: user.user_id }, transaction);
        }
        return { updated: await loadBookingDetails(booking.booking_id, transaction), spacePublicId: space.public_id };
    });

    emitToSpaceDate(spacePublicId, updated.booking_date, status === 'REJECTED' ? 'booking:released' : 'booking:updated', toBookingSlot(updated));
    return updated;
};

/**
 * Reprograma una reserva confirmada, reprogramada o no asistida: fecha, horas y precio. El precio ajusta el total del pago
 * y exige `payment.create`. Pasa a RESCHEDULED; una no asistida debe cambiar de fecha u horario.
 */
export const reschedule = async (bookingPublicId: string, data: RescheduleBookingInput, user: AuthenticatedUser) => {
    assertPermission(user, 'booking.confirm');

    const result = await sequelize.transaction(async (transaction) => {
        const { booking, space, payment } = await lockBooking(bookingPublicId, user, transaction);
        if (booking.status === 'PENDING') throw new BadRequestError('Confirma la reserva antes de reprogramarla');
        assertTransition(booking.status, 'RESCHEDULE');

        const slot = { date: data.booking_date, startTime: data.start_time, endTime: data.end_time };
        const changesHours = slot.startTime !== booking.start_time.slice(0, 5) || slot.endTime !== booking.end_time.slice(0, 5);
        const movesSlot = changesHours || slot.date !== booking.booking_date;
        const changesPrice = toCents(data.total_amount) !== toCents(booking.total_amount);
        if (!movesSlot && !changesPrice) throw new BadRequestError('No hay cambios para reprogramar');
        if (booking.status === 'NO_SHOW' && !movesSlot) throw new BadRequestError('Para reprogramar una reserva no asistida cambia su fecha u horario');
        if (changesPrice) assertPermission(user, 'payment.create');

        if (movesSlot) {
            // Serializa con las altas y bloqueos del espacio.
            await SpaceRepository.lockById(space.space_id, transaction);
            if (changesHours) assertDuration(toMinutes(slot.startTime), toMinutes(slot.endTime), space.minimum_booking_minutes, space.maximum_booking_minutes);
            await assertSlotAvailable(space, (await findCountry(space.sucursal_id, transaction)).time_zone, slot, transaction, booking.booking_id);
            await assertNoActiveHold(space, slot, transaction);
        }
        if (changesPrice) {
            const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
            const plan = planPriceChange(payment.total_amount, booking.total_amount, data.total_amount, movements, payment.moneda);
            await PaymentRepository.update(payment, { total_amount: plan.totalAmount, status: plan.status, user_update: user.user_id }, transaction);
        }

        const previousSlot = toBookingSlot(booking);
        await BookingRepository.update(booking, {
            booking_date: slot.date, start_time: `${slot.startTime}:00`, end_time: `${slot.endTime}:00`,
            total_amount: data.total_amount.toFixed(2), status: 'RESCHEDULED', user_update: user.user_id,
        }, transaction);
        return { updated: await loadBookingDetails(booking.booking_id, transaction), previousSlot, movesSlot, spacePublicId: space.public_id };
    });

    const { updated, previousSlot, movesSlot, spacePublicId } = result;
    if (movesSlot) {
        emitToSpaceDate(spacePublicId, previousSlot.date, 'booking:released', previousSlot);
        emitToSpaceDate(spacePublicId, updated.booking_date, 'booking:created', toBookingSlot(updated));
    } else {
        emitToSpaceDate(spacePublicId, updated.booking_date, 'booking:updated', toBookingSlot(updated));
    }
    return updated;
};

/**
 * Aprueba (PAID) o rechaza (FAILED) un comprobante por revisar, o reembolsa (REFUNDED) un cobro completo.
 * Recalcula el estado del pago; aprobar confirma además sus reservas pendientes.
 */
export const updateMovementStatus = async (movementPublicId: string, { status, reason }: UpdateMovementStatusInput, user: AuthenticatedUser) => {
    assertPermission(user, status === 'PAID' ? 'payment.confirmed' : 'payment.refused');

    return await sequelize.transaction(async (transaction) => {
        const movement = await PaymentRepository.findMovementByPublicId(movementPublicId, transaction);
        if (!movement) throw new NotFoundError('Movimiento no encontrado');
        const payment = await PaymentRepository.lockById(movement.payment_id, transaction);
        const booking = await BookingRepository.findFirstByPaymentId(movement.payment_id, transaction);
        if (!payment || !booking) throw new NotFoundError('Pago no encontrado');
        await resolveSpaceByIdForUser(booking.space_id, user);
        await movement.reload({ transaction });
        if (movement.direction === 'OUT') throw new BadRequestError('Las devoluciones no se aprueban, rechazan ni reembolsan');
        if (movement.payment_gateway && status !== 'REFUNDED') throw new BadRequestError('Los cobros con Mercado Pago no se aprueban ni rechazan desde el panel');

        const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
        const totalCents = toCents(payment.total_amount);
        const paidCents = sumCents(movements, 'PAID');

        if (status === 'PAID') {
            if (movement.status !== 'AWAITING_APPROVAL') throw new BadRequestError('Solo se pueden aprobar comprobantes por revisar');
            if (payment.status === 'CANCELED') throw new BadRequestError('No se puede aprobar el comprobante: el pago ya no tiene reservas vigentes');
            const collection = planCollection(totalCents, paidCents, toCents(movement.amount));
            await PaymentRepository.updateMovement(movement, { status, payment_date: new Date(), received_by: user.user_id, user_update: user.user_id }, transaction);
            await PaymentRepository.update(payment, { status: collection.state, user_update: user.user_id }, transaction);
            await confirmFunded(payment.payment_id, user.user_id, transaction);
        } else if (status === 'FAILED') {
            if (movement.status !== 'AWAITING_APPROVAL') throw new BadRequestError('Solo se pueden rechazar comprobantes por revisar');
            await PaymentRepository.updateMovement(movement, { status, status_reason: reason?.trim() || null, user_update: user.user_id }, transaction);
        } else {
            if (movement.status !== 'PAID') throw new BadRequestError('Solo se pueden reembolsar pagos cobrados');
            if (paidCents < toCents(movement.amount)) {
                throw new BadRequestError(`No se puede reembolsar: tras las devoluciones de este pago solo quedan ${payment.moneda} ${fromCents(paidCents)} cobrados.`);
            }
            const { time_zone } = await findCountry(payment.sucursal_id, transaction);
            await assertCoverage(payment, { refundCents: toCents(movement.amount), startedIn: time_zone },
                ({ closed, paid }) => `No se puede reembolsar: ${closed} cubren reservas ya iniciadas, completadas, no asistidas o reprogramadas y solo quedarían ${paid} cobrados.`,
                transaction);
            if (movement.payment_gateway) {
                if (!movement.payment_reference) throw new BadRequestError('El cobro no tiene el id del pago de Mercado Pago para reembolsarlo');
                await BookingGatewayService.refundPayment(payment.sucursal_id, movement.payment_reference, `refund-${movement.public_id}`);
            }
            await PaymentRepository.updateMovement(movement, { status, status_reason: reason?.trim() || null, user_update: user.user_id }, transaction);
            if (payment.status !== 'CANCELED') {
                const state = collectedState(totalCents, paidCents - toCents(movement.amount));
                await PaymentRepository.update(payment, { status: state, user_update: user.user_id }, transaction);
            }
        }
        return loadBookingDetails(booking.booking_id, transaction);
    });
};

// Libera las reservas pendientes que no reciben nada de lo cobrado y cuyo cliente no llegó; devuelve cuántas liberó.
export const releaseUnattended = async (graceMinutes: number): Promise<number> => {
    let released = 0;
    for (const booking of await BookingRepository.findUnattended(graceMinutes)) {
        const canceled = await sequelize.transaction(async (transaction) => {
            const payment = await PaymentRepository.lockById(booking.payment_id, transaction);
            const current = await BookingRepository.findByPublicId(booking.public_id, transaction);
            if (!payment || current?.status !== 'PENDING') return false;
            const bookings = await BookingRepository.findByPaymentId(payment.payment_id, transaction);
            const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
            if (fundedPendingIds(bookings, sumCents(movements, 'PAID')).includes(current.booking_id)) return false;
            await releaseLocked(current, payment, 'CANCELED', NO_SHOW_REASON, null, transaction);
            return true;
        });
        if (!canceled) continue;
        released += 1;
        emitToSpaceDate(booking.space!.public_id, booking.booking_date, 'booking:released', toBookingSlot(booking));
    }
    return released;
};

export const getDetail = async (bookingPublicId: string, user: AuthenticatedUser) => {
    const booking = await BookingRepository.findByPublicIdWithDetails(bookingPublicId);
    if (!booking) throw new NotFoundError('Reserva no encontrada');
    await resolveSpaceByIdForUser(booking.space_id, user);
    return booking;
};

// Datos completos de un movimiento, dentro del alcance del usuario.
export const getMovementDetails = async (movementPublicId: string, user: AuthenticatedUser) => {
    const movement = await PaymentRepository.findMovementDetails(movementPublicId);
    if (!movement) throw new NotFoundError('Movimiento no encontrado');
    const booking = await BookingRepository.findFirstByPaymentId(movement.payment_id);
    if (!booking) throw new NotFoundError('Pago no encontrado');
    await resolveSpaceByIdForUser(booking.space_id, user);
    return movement;
};

// Datos completos de una reserva, dentro del alcance del usuario.
export const getBookingDetails = async (bookingPublicId: string, user: AuthenticatedUser) => {
    const booking = await BookingRepository.findDetails(bookingPublicId);
    if (!booking) throw new NotFoundError('Reserva no encontrada');
    await resolveSpaceByIdForUser(booking.space_id, user);
    return booking;
};

// Reservas vigentes y holds activos del espacio entre dos fechas.
export const getSpaceOccupancy = async (spacePublicId: string, { startDate, endDate, showAll }: AdminOccupancyQuery, user: AuthenticatedUser) => {
    const space = await resolveSpaceForUser(spacePublicId, user);
    const [bookings, holds] = await Promise.all([
        BookingRepository.findOccupancy(space.space_id, startDate, endDate, showAll),
        RecursosBookingRepository.findActiveHolds(space.space_id, startDate, endDate),
    ]);
    return { bookings, holds };
};
