import { Op } from 'sequelize';
import type { CreationAttributes, Transaction } from 'sequelize';
import { BookingHold } from '../database/models';
import { overlapWhere } from './bookingAdmin.repository';

// Borra los holds vencidos del espacio: liberan su franja y su fila del índice único por slot.
export const destroyExpired = (spaceId: number, transaction: Transaction) => BookingHold.destroy({
    where: { space_id: spaceId, status: 'ACTIVE', expires_at: { [Op.lte]: new Date() } },
    transaction,
});

export const findUserActive = (spaceId: number, userId: number, transaction: Transaction) => BookingHold.findAll({
    where: { space_id: spaceId, user_id: userId, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() } },
    order: [['booking_date', 'ASC'], ['start_time', 'ASC']],
    transaction,
});

// Hold activo de otro usuario que choca con la franja.
export const findOthersOverlap = (spaceId: number, userId: number, date: string, start: string, end: string, transaction: Transaction) => BookingHold.findOne({
    where: {
        space_id: spaceId, user_id: { [Op.ne]: userId }, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() },
        ...overlapWhere(date, start, end),
    },
    transaction,
});

// Hold activo propio, fuera de `excludedIds`, que se superpone con la franja.
export const findOwnOverlap = (spaceId: number, userId: number, date: string, start: string, end: string, transaction: Transaction, excludedIds: number[] = []) => BookingHold.findOne({
    where: {
        space_id: spaceId, user_id: userId, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() }, hold_id: { [Op.notIn]: [0, ...excludedIds] },
        ...overlapWhere(date, start, end),
    },
    transaction,
});

// Holds activos propios pegados a la franja el mismo día: terminan cuando empieza o empiezan cuando termina.
export const findOwnTouching = (spaceId: number, userId: number, date: string, start: string, end: string, transaction: Transaction, excludedIds: number[] = []) => BookingHold.findAll({
    where: {
        space_id: spaceId, user_id: userId, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() }, booking_date: date,
        hold_id: { [Op.notIn]: [0, ...excludedIds] },
        [Op.or]: [{ end_time: `${start}:00` }, { start_time: `${end}:00` }],
    },
    order: [['start_time', 'ASC']],
    transaction,
});

// Holds activos del usuario que se pisan con la franja.
export const findUserOverlapping = (spaceId: number, userId: number, date: string, start: string, end: string, transaction: Transaction) => BookingHold.findAll({
    where: { space_id: spaceId, user_id: userId, status: 'ACTIVE', ...overlapWhere(date, start, end) },
    transaction,
});

export const create = (data: CreationAttributes<BookingHold>, transaction: Transaction) => BookingHold.create(data, { transaction });

export const updateSlot = (hold: BookingHold, date: string, start: string, end: string, transaction: Transaction) => hold.update(
    { booking_date: date, start_time: start, end_time: end }, { transaction },
);

export const destroyByIds = (holdIds: number[], transaction: Transaction) => BookingHold.destroy({
    where: { hold_id: { [Op.in]: holdIds } },
    transaction,
});

export const updateWindow = (holdIds: number[], expiresAt: Date, extensionCount: number, transaction: Transaction) => BookingHold.update(
    { expires_at: expiresAt, extension_count: extensionCount },
    { where: { hold_id: { [Op.in]: holdIds } }, transaction },
);
