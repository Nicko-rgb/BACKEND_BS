import { literal, Op } from 'sequelize';
import type { CreationAttributes, InferAttributes, Transaction } from 'sequelize';
import { Booking, BookingHold } from '../database/models';
import { Company } from '../../companys/database/models';
import { ACTIVE_BOOKING_STATUSES, OCCUPYING_BOOKING_STATUSES } from '../interfaces/booking.interface';

export const findSucursal = (sucursalId: number, transaction?: Transaction) => Company.findByPk(sucursalId, {
    include: [{ association: 'country' }, { association: 'parentCompany' }], transaction,
});

// Franjas del mismo día que se pisan con [start, end).
export const overlapWhere = (date: string, start: string, end: string) => ({
    booking_date: date, start_time: { [Op.lt]: end }, end_time: { [Op.gt]: start },
});

export const findOverlap = (spaceId: number, date: string, start: string, end: string, transaction: Transaction, excludedBookingId = 0) => Booking.findOne({
    where: {
        space_id: spaceId, status: { [Op.in]: [...OCCUPYING_BOOKING_STATUSES] }, booking_id: { [Op.ne]: excludedBookingId },
        ...overlapWhere(date, start, end),
    }, transaction,
});

export const findActiveHold = (spaceId: number, date: string, start: string, end: string, transaction: Transaction) => BookingHold.findOne({
    where: {
        space_id: spaceId, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() },
        ...overlapWhere(date, start, end),
    }, transaction,
});

export const create = (data: CreationAttributes<Booking>, transaction: Transaction) => Booking.create(data, { transaction });

export const findByPublicId = (publicId: string, transaction: Transaction) => Booking.findOne({
    where: { public_id: publicId }, transaction,
});

const userName = ['first_name', 'last_name'];

// Reserva con su espacio, quién la modificó por última vez y su pago con el cliente y quién lo registró.
export const findDetails = (publicId: string) => Booking.findOne({
    where: { public_id: publicId },
    include: [
        { association: 'space', attributes: ['name'] },
        { association: 'updater', attributes: userName },
        {
            association: 'payment', attributes: ['receipt_number', 'moneda'],
            include: [{ association: 'user', attributes: [...userName, 'phone', 'email'] }, { association: 'creator', attributes: userName }],
        },
    ],
});

export const update = (booking: Booking, data: Partial<InferAttributes<Booking>>, transaction: Transaction) => booking.update(data, { transaction });

export const confirmPendingByIds = (bookingIds: number[], userId: number | null, transaction: Transaction) => Booking.update(
    { status: 'CONFIRMED', user_update: userId },
    { where: { booking_id: bookingIds, status: 'PENDING' }, transaction },
);

// Reservas pendientes o confirmadas que le quedan a un pago.
// Primera reserva del pago: da el espacio para validar el alcance y la forma del detalle.
export const findFirstByPaymentId = (paymentId: number, transaction?: Transaction) => Booking.findOne({
    where: { payment_id: paymentId }, order: [['booking_id', 'ASC']], transaction,
});

// Estado y precio de todas las reservas del pago.
export const findByPaymentId = (paymentId: number, transaction: Transaction) => Booking.findAll({
    where: { payment_id: paymentId }, attributes: ['booking_id', 'status', 'total_amount', 'booking_date', 'start_time'], transaction,
});

// Reservas del pago que conservan su horario y su precio.
// Reservas del pago con el public_id de su espacio, para avisar por socket.
export const findWithSpaceByPaymentId = (paymentId: number, transaction?: Transaction) => Booking.findAll({
    where: { payment_id: paymentId },
    include: [{ association: 'space', attributes: ['space_id', 'public_id'] }],
    transaction,
});

export const countOccupyingByPaymentId = (paymentId: number, transaction: Transaction) => Booking.count({
    where: { payment_id: paymentId, status: { [Op.in]: [...OCCUPYING_BOOKING_STATUSES] } }, transaction,
});

/** Reservas PENDING sin comprobantes por aprobar en su pago que ya pasaron su inicio más la tolerancia, en la hora del país. */
export const findUnattended = (graceMinutes: number) => Booking.findAll({
    where: {
        status: 'PENDING',
        [Op.and]: [
            literal(`("Booking"."booking_date" + "Booking"."start_time") AT TIME ZONE "space->sucursal->country"."time_zone" <= NOW() - INTERVAL '${Number(graceMinutes)} minutes'`),
            literal(`NOT EXISTS (SELECT 1 FROM dsg_bss_payment_movement m WHERE m.payment_id = "Booking"."payment_id" AND m.status = 'AWAITING_APPROVAL')`),
        ],
    },
    include: [{
        association: 'space', attributes: ['public_id'], required: true,
        include: [{
            association: 'sucursal', attributes: ['company_id'], required: true,
            include: [{ association: 'country', attributes: ['time_zone'], required: true }],
        }],
    }],
});

// Pago con su cliente, reservas y movimientos; `separate` carga cada lista en su propia consulta.
const paymentInclude = {
    association: 'payment',
    include: [
        { association: 'user', attributes: ['public_id', 'first_name', 'last_name', 'email', 'phone'] },
        {
            association: 'movements',
            attributes: ['movement_id', 'public_id', 'payment_id', 'payment_type_id', 'channel', 'direction', 'amount', 'status', 'status_reason', 'payment_gateway', 'payment_proof_url', 'payment_proof_number', 'payment_date', 'created_at'],
            separate: true,
            order: [['movement_id', 'ASC']] as [string, string][],
            include: [{ association: 'payment_type', attributes: ['payment_type_id', 'name'] }],
        },
        {
            association: 'bookings',
            attributes: ['booking_id', 'public_id', 'payment_id', 'booking_date', 'start_time', 'end_time', 'status', 'total_amount'],
            separate: true,
            order: [['booking_date', 'ASC'], ['start_time', 'ASC'], ['booking_id', 'ASC']] as [string, string][],
        },
    ],
};

// Reserva con su pago, cliente, reservas hermanas y movimientos — la forma que consume toBookingDto.
export const findByIdWithDetails = (bookingId: number, transaction?: Transaction) => Booking.findByPk(bookingId, {
    include: [paymentInclude], transaction,
});

export const findByPublicIdWithDetails = (publicId: string) => Booking.findOne({
    where: { public_id: publicId }, include: [paymentInclude],
});

// Reservas del espacio entre dos fechas con el nombre del cliente: las que ocupan horario o, con `showAll`, todas.
export const findOccupancy = (spaceId: number, startDate: string, endDate: string, showAll: boolean) => Booking.findAll({
    where: {
        space_id: spaceId,
        booking_date: { [Op.between]: [startDate, endDate] },
        ...(showAll ? {} : { status: { [Op.in]: [...OCCUPYING_BOOKING_STATUSES] } }),
    },
    attributes: ['public_id', 'booking_date', 'start_time', 'end_time', 'status', 'total_amount'],
    include: [{
        association: 'payment', attributes: ['payment_id', 'moneda'],
        include: [{ association: 'user', attributes: ['first_name', 'last_name'] }],
    }],
    order: [['booking_date', 'ASC'], ['start_time', 'ASC']],
});

// Reservas vigentes desde una fecha en los espacios de estas sucursales.
export const countActiveBySucursalIds = (sucursalIds: number[], fromDate: string) => Booking.count({
    where: { status: { [Op.in]: [...ACTIVE_BOOKING_STATUSES] }, booking_date: { [Op.gte]: fromDate } },
    include: [{ association: 'space', attributes: [], where: { sucursal_id: { [Op.in]: sucursalIds } }, required: true }],
});
