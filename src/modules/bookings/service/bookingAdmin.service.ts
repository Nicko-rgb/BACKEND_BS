import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as PaymentRepository from '../repository/paymentBooking.repository';
import * as RecursosBookingRepository from '../repository/recursosBooking.repository';
import * as SpaceRepository from '../../companys/repository/space.repository';
import * as HourRepository from '../../companys/repository/hour.repository';
import * as ConfigurationRepository from '../../companys/repository/sucursalConfig.repository';
import { resolveSpaceByIdForUser, resolveSpaceForUser } from '../../companys/service/entityResolver.service';
import * as UserManageBookingService from '../../users/service/userManageBooking.service';
import { PAYABLE_BOOKING_STATUSES } from '../interfaces/booking.interface';
import type { CancelBookingInput, CreateManualBookingInput, ListSpaceBookingsQuery, RegisterBookingPaymentInput } from '../interfaces/booking.interface';
import type { Booking, PaymentBooking } from '../database/models';
import type { OccupancyQuery } from '../interfaces/recursosBooking.interface';
import { assertFutureBooking, assertOpenSchedule, toDayOfWeek, toMinutes } from '../utils/bookingTime';
import { emitToSpaceDate, toBookingSlot } from '../utils/bookingSocket';
import { fromCents, planCollection, planInitialCollection, summarizePayments, toCents } from '../utils/bookingPayments';
import type { CollectionPlan } from '../utils/bookingPayments';

const NO_SHOW_REASON = 'Liberada automáticamente: el cliente no llegó a tiempo';

/** Cobrar dinero (adelanto, total o saldo) exige confirmar pagos; system.full_access lo cubre. */
const canConfirmPayments = (user: AuthenticatedUser): boolean =>
    user.permissions.includes('system.full_access') || user.permissions.includes('payment.confirmed');

// Tipo de pago habilitado en el país de la sucursal.
const findPaymentType = async (paymentTypeId: number, countryId: number, transaction: Transaction) => {
    const paymentType = await PaymentRepository.findEnabledType(paymentTypeId, countryId, transaction);
    if (!paymentType) throw new BadRequestError('El tipo de pago no está disponible en el país de la sucursal');
    return paymentType;
};

// Registra el dinero recibido en persona por el usuario.
const collect = (paymentId: number, paymentTypeId: number, { concept, cents }: CollectionPlan, user: AuthenticatedUser, transaction: Transaction) =>
    PaymentRepository.createMovement({
        payment_id: paymentId, payment_type_id: paymentTypeId, concept,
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

// Cancela la reserva y, si era la última activa, también su pago; los cobros se conservan.
const cancelLocked = async (booking: Booking, payment: PaymentBooking, reason: string | null, userId: number | null, transaction: Transaction) => {
    await BookingRepository.update(booking, { status: 'CANCELED', cancellation_reason: reason, user_update: userId }, transaction);
    if (await BookingRepository.countActiveByPaymentId(payment.payment_id, transaction) === 0) {
        await PaymentRepository.update(payment, { status: 'CANCELED', user_update: userId }, transaction);
    }
};

/**
 * Reserva manual por administrador: cliente, pago y reserva se confirman o revierten juntos.
 * Registra un movimiento solo si se cobró dinero (DEPOSIT o PAID), que exige `payment.confirmed`.
 */
export const create = async (spacePublicId: string, data: CreateManualBookingInput, user: AuthenticatedUser) => {
    if (data.payment_status !== 'PENDING' && !canConfirmPayments(user)) {
        throw new ForbiddenError('No tienes permiso para registrar pagos recibidos', { required: ['payment.confirmed'] });
    }
    // Valida el adelanto antes de tocar la BD.
    const collection = planInitialCollection(data.payment_status, data.total_amount, data.deposit_amount);

    const created = await sequelize.transaction(async (transaction) => {
        // Serializa las altas manuales del espacio y sus cambios de horario.
        const space = await resolveSpaceForUser(spacePublicId, user, transaction);
        const sucursal = await BookingRepository.findSucursal(space.sucursal_id, transaction);
        if (!sucursal?.parent_company_id || !sucursal.country) throw new NotFoundError('Sucursal o país no encontrado');

        const start = toMinutes(data.start_time);
        const end = toMinutes(data.end_time);
        const duration = end - start;
        if (duration <= 0 || duration < space.minimum_booking_minutes || duration > space.maximum_booking_minutes) {
            throw new BadRequestError(`La duración debe estar entre ${space.minimum_booking_minutes} y ${space.maximum_booking_minutes} minutos`);
        }
        assertFutureBooking(data.booking_date, data.start_time, sucursal.country.time_zone);
        const config = await ConfigurationRepository.findBySucursalId(space.sucursal_id, transaction);
        if (!config?.opening_time || !config.closing_time
            || start < toMinutes(config.opening_time) || end > (toMinutes(config.closing_time) || 1440)) {
            throw new BadRequestError('La reserva está fuera del horario configurado de la sucursal');
        }
        const hours = await HourRepository.findBySpaceAndDay(space.space_id, toDayOfWeek(data.booking_date), transaction);
        assertOpenSchedule(start, end, hours);

        // Respeta también la separación configurada entre reservas.
        const buffer = space.booking_buffer_minutes ?? 0;
        if (await BookingRepository.findOverlap(space.space_id, data.booking_date, data.start_time, data.end_time, transaction, buffer)) {
            throw new ConflictError('El espacio ya tiene una reserva en ese horario');
        }
        if (await BookingRepository.findActiveHold(space.space_id, data.booking_date, data.start_time, data.end_time, transaction, buffer)) {
            throw new ConflictError('El horario tiene un bloqueo temporal activo');
        }

        const { client } = await UserManageBookingService.createBookingClient(data.client, sucursal.country_id, user, transaction);
        const totalAmount = data.total_amount.toFixed(2);
        const payment = await PaymentRepository.create({
            tenant_id: space.tenant_id, sucursal_id: space.sucursal_id, user_id: client.user_id,
            total_amount: totalAmount, moneda: sucursal.country.iso_currency,
            status: collection?.state ?? 'PENDING',
            user_create: user.user_id, user_update: null,
        }, transaction);

        if (collection) {
            const paymentType = await findPaymentType(data.payment_type_id!, sucursal.country_id, transaction);
            await collect(payment.payment_id, paymentType.payment_type_id, collection, user, transaction);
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

// Cobro posterior del pago, total o parcial: agrega un movimiento y confirma sus reservas pendientes.
export const registerPayment = async (bookingPublicId: string, data: RegisterBookingPaymentInput, user: AuthenticatedUser) => {
    return await sequelize.transaction(async (transaction) => {
        const { booking, space, payment } = await lockBooking(bookingPublicId, user, transaction);
        if (!(PAYABLE_BOOKING_STATUSES as readonly string[]).includes(booking.status)) {
            throw new BadRequestError('Solo se pueden registrar pagos en reservas pendientes o confirmadas');
        }

        const sucursal = await BookingRepository.findSucursal(space.sucursal_id, transaction);
        if (!sucursal?.country) throw new NotFoundError('Sucursal o país no encontrado');
        const paymentType = await findPaymentType(data.payment_type_id, sucursal.country_id, transaction);

        const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
        const { paidAmount } = summarizePayments(payment.total_amount, movements);
        const collection = planCollection(toCents(payment.total_amount), toCents(paidAmount), toCents(data.amount));

        await collect(payment.payment_id, paymentType.payment_type_id, collection, user, transaction);
        await PaymentRepository.update(payment, { status: collection.state, user_update: user.user_id }, transaction);
        await BookingRepository.confirmPendingByPaymentId(payment.payment_id, user.user_id, transaction);

        return loadBookingDetails(booking.booking_id, transaction);
    });
};

// Confirma una reserva pendiente: se mantiene aunque falte pagar.
export const confirm = async (bookingPublicId: string, user: AuthenticatedUser) => {
    const { confirmed, spacePublicId } = await sequelize.transaction(async (transaction) => {
        const { booking, space } = await lockBooking(bookingPublicId, user, transaction);
        if (booking.status !== 'PENDING') throw new BadRequestError('Solo se pueden confirmar reservas pendientes');

        await BookingRepository.update(booking, { status: 'CONFIRMED', user_update: user.user_id }, transaction);
        return { confirmed: await loadBookingDetails(booking.booking_id, transaction), spacePublicId: space.public_id };
    });

    emitToSpaceDate(spacePublicId, confirmed.booking_date, 'booking:updated', toBookingSlot(confirmed));
    return confirmed;
};

// Cancela una reserva pendiente o confirmada y libera su horario.
export const cancel = async (bookingPublicId: string, { reason }: CancelBookingInput, user: AuthenticatedUser) => {
    const { canceled, spacePublicId } = await sequelize.transaction(async (transaction) => {
        const { booking, space, payment } = await lockBooking(bookingPublicId, user, transaction);
        if (!(PAYABLE_BOOKING_STATUSES as readonly string[]).includes(booking.status)) {
            throw new BadRequestError('Solo se pueden cancelar reservas pendientes o confirmadas');
        }

        await cancelLocked(booking, payment, reason?.trim() || null, user.user_id, transaction);
        return { canceled: await loadBookingDetails(booking.booking_id, transaction), spacePublicId: space.public_id };
    });

    emitToSpaceDate(spacePublicId, canceled.booking_date, 'booking:released', toBookingSlot(canceled));
    return canceled;
};

// Libera las reservas pendientes sin pago cuyo cliente no llegó; devuelve cuántas liberó.
export const releaseUnattended = async (graceMinutes: number): Promise<number> => {
    let released = 0;
    for (const booking of await BookingRepository.findUnattended(graceMinutes)) {
        const canceled = await sequelize.transaction(async (transaction) => {
            const payment = await PaymentRepository.lockById(booking.payment_id, transaction);
            const current = await BookingRepository.findByPublicId(booking.public_id, transaction);
            if (!payment || payment.status !== 'PENDING' || current?.status !== 'PENDING') return false;
            await cancelLocked(current, payment, NO_SHOW_REASON, null, transaction);
            return true;
        });
        if (!canceled) continue;
        released += 1;
        emitToSpaceDate(booking.space!.public_id, booking.booking_date, 'booking:released', toBookingSlot(booking));
    }
    return released;
};

export const listBySpace = async (spacePublicId: string, query: ListSpaceBookingsQuery, user: AuthenticatedUser) => {
    const space = await resolveSpaceForUser(spacePublicId, user);
    return BookingRepository.listBySpace(space.space_id, query);
};

// Holds activos del espacio entre dos fechas.
export const listHolds = async (spacePublicId: string, { startDate, endDate }: OccupancyQuery) => {
    const spaceId = await SpaceRepository.getSpaceIdByPublicId(spacePublicId);
    if (!spaceId) throw new NotFoundError('Espacio no encontrado');
    return RecursosBookingRepository.findActiveHolds(spaceId, startDate, endDate);
};
