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

// Hold activo de otro usuario que choca con la franja, contando el margen entre reservas.
export const findOthersOverlap = (spaceId: number, userId: number, date: string, start: string, end: string, buffer: number, transaction: Transaction) => BookingHold.findOne({
    where: {
        space_id: spaceId, user_id: { [Op.ne]: userId }, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() },
        ...overlapWhere(date, start, end, buffer),
    },
    transaction,
});

// Hold activo propio, distinto de `excludedHoldId`, que se superpone con la franja (sin margen).
export const findOwnOverlap = (spaceId: number, userId: number, date: string, start: string, end: string, transaction: Transaction, excludedHoldId = 0) => BookingHold.findOne({
    where: {
        space_id: spaceId, user_id: userId, status: 'ACTIVE', expires_at: { [Op.gt]: new Date() }, hold_id: { [Op.ne]: excludedHoldId },
        ...overlapWhere(date, start, end, 0),
    },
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
