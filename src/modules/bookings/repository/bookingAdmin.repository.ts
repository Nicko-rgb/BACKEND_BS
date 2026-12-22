import { literal, Op } from 'sequelize';
import type { CreationAttributes, InferAttributes, Transaction, WhereOptions } from 'sequelize';
import { Booking, BookingHold } from '../database/models';
import { Company } from '../../companys/database/models';
import type { ListSpaceBookingsQuery } from '../interfaces/booking.interface';
import { toSequelizePagination } from '../../../shared/utils/paginate';
import { overlapWindows } from '../utils/bookingTime';

export const findSucursal = (sucursalId: number, transaction?: Transaction) => Company.findByPk(sucursalId, {
    include: [{ association: 'country' }, { association: 'parentCompany' }], transaction,
});

export const overlapWhere = (date: string, start: string, end: string, buffer: number) => ({
    [Op.or]: overlapWindows(date, start, end, buffer).map((window) => ({
        booking_date: window.date,
        start_time: { [Op.lt]: window.end }, end_time: { [Op.gt]: window.start },
    })),
});

export const findOverlap = (spaceId: number, date: string, start: string, end: string, transaction: Transaction, buffer = 0) => Booking.findOne({
    where: {
        space_id: spaceId, status: { [Op.in]: ['PENDING', 'CONFIRMED'] },
        ...overlapWhere(date, start, end, buffer),
    }, transaction,
});

export const findActiveHold = (spaceId: number, date: string, start: string, end: string, transaction: Transaction, buffer = 0) => BookingHold.findOne({
    where: {
        space_id: spaceId, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() },
        ...overlapWhere(date, start, end, buffer),
    }, transaction,
});

export const create = (data: CreationAttributes<Booking>, transaction: Transaction) => Booking.create(data, { transaction });

export const findByPublicId = (publicId: string, transaction: Transaction) => Booking.findOne({
    where: { public_id: publicId }, transaction,
});

export const update = (booking: Booking, data: Partial<InferAttributes<Booking>>, transaction: Transaction) => booking.update(data, { transaction });

export const confirmPendingByPaymentId = (paymentId: number, userId: number, transaction: Transaction) => Booking.update(
    { status: 'CONFIRMED', user_update: userId },
    { where: { payment_id: paymentId, status: 'PENDING' }, transaction },
);

// Reservas pendientes o confirmadas que le quedan a un pago.
export const countActiveByPaymentId = (paymentId: number, transaction: Transaction) => Booking.count({
    where: { payment_id: paymentId, status: { [Op.in]: ['PENDING', 'CONFIRMED'] } }, transaction,
});

/** Reservas PENDING sin cobros ni comprobantes por aprobar que ya pasaron su inicio más la tolerancia, en la hora del país. */
export const findUnattended = (graceMinutes: number) => Booking.findAll({
    where: {
        status: 'PENDING',
        [Op.and]: [
            literal(`("Booking"."booking_date" + "Booking"."start_time") AT TIME ZONE "space->sucursal->country"."time_zone" <= NOW() - INTERVAL '${Number(graceMinutes)} minutes'`),
            literal(`NOT EXISTS (SELECT 1 FROM dsg_bss_payment_movement m WHERE m.payment_id = "Booking"."payment_id" AND m.status IN ('AWAITING_APPROVAL', 'PAID'))`),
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

// `separate`: los movimientos (hasMany) se cargan en una consulta aparte, compatible con limit/offset.
const paymentInclude = {
    association: 'payment',
    include: [
        { association: 'user', attributes: ['public_id', 'first_name', 'last_name', 'email', 'phone'] },
        {
            association: 'movements',
            attributes: ['movement_id', 'public_id', 'payment_id', 'concept', 'payment_type_id', 'amount', 'status', 'payment_date', 'payment_gateway', 'created_at'],
            separate: true,
            order: [['movement_id', 'ASC']] as [string, string][],
            include: [{ association: 'payment_type', attributes: ['payment_type_id', 'name'] }],
        },
    ],
};

// Reserva con su pago, cliente y movimientos — la forma que consume toBookingDto.
export const findByIdWithDetails = (bookingId: number, transaction?: Transaction) => Booking.findByPk(bookingId, {
    include: [paymentInclude], transaction,
});

export const listBySpace = (spaceId: number, query: ListSpaceBookingsQuery) => {
    const where: WhereOptions = {
        space_id: spaceId,
        booking_date: { [Op.between]: [query.start_date, query.end_date] },
        ...(query.status ? { status: query.status } : {}),
    };
    return Booking.findAndCountAll({
        where,
        include: [paymentInclude],
        order: [['booking_date', 'ASC'], ['start_time', 'ASC'], ['booking_id', 'ASC']],
        distinct: true,
        ...toSequelizePagination(query),
    });
};

// Reservas pendientes o confirmadas desde una fecha en los espacios de estas sucursales.
export const countActiveBySucursalIds = (sucursalIds: number[], fromDate: string) => Booking.count({
    where: { status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, booking_date: { [Op.gte]: fromDate } },
    include: [{ association: 'space', attributes: [], where: { sucursal_id: { [Op.in]: sucursalIds } }, required: true }],
});
