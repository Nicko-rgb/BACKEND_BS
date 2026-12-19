import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import { BadRequestError, ConflictError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import * as HoldRepository from '../repository/holdBooking.repository';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as HourRepository from '../../companys/repository/hour.repository';
import * as SpaceRepository from '../../companys/repository/space.repository';
import type { Space } from '../../companys/database/models';
import type { BookingHold } from '../database/models';
import { findPublishedSpace } from './recursosBooking.service';
import { assertFutureBooking, assertOpenSchedule, toDayOfWeek, toMinutes } from '../utils/bookingTime';
import { emitToSpaceDate, toHoldSlot } from '../utils/bookingSocket';
import type { CreateHoldsInput, CreateHoldsResult, ExtendHoldsInput, HoldSlotInput, HoldWindow, ReleaseHoldsInput, ResizeHoldInput } from '../interfaces/holdBooking.interface';

const HOLD_MINUTES = 5;
const EXTENSION_MINUTES = 2;

const toWindow = (hold: BookingHold): HoldWindow => ({
    expiresAt: hold.expires_at,
    extensionCount: hold.extension_count,
    extensionLimit: hold.extension_limit,
});

const emitHolds = (spacePublicId: string, event: string, holds: BookingHold[]) => {
    holds.forEach((hold) => emitToSpaceDate(spacePublicId, hold.booking_date, event, toHoldSlot(hold)));
};

const isSameSlot = (hold: BookingHold, slot: HoldSlotInput) => {
    const { date, startTime, endTime } = toHoldSlot(hold);
    return slot.date === date && slot.startTime === startTime && slot.endTime === endTime;
};

/** Valida una franja contra duración, horario abierto del día, fecha futura, reservas y holds; devuelve el motivo del rechazo o null. */
const findSlotConflict = async (space: Space, slot: HoldSlotInput, userId: number, transaction: Transaction, excludedHoldId?: number): Promise<string | null> => {
    try {
        const start = toMinutes(slot.startTime);
        const end = toMinutes(slot.endTime);
        const duration = end - start;
        if (duration < space.minimum_booking_minutes || duration > space.maximum_booking_minutes) {
            throw new BadRequestError(`La duración debe estar entre ${space.minimum_booking_minutes} y ${space.maximum_booking_minutes} minutos`);
        }
        assertFutureBooking(slot.date, slot.startTime, space.sucursal!.country!.time_zone);
        assertOpenSchedule(start, end, await HourRepository.findBySpaceAndDay(space.space_id, toDayOfWeek(slot.date), transaction));

        const buffer = space.booking_buffer_minutes ?? 0;
        if (await BookingRepository.findOverlap(space.space_id, slot.date, slot.startTime, slot.endTime, transaction, buffer)) {
            throw new ConflictError('El horario ya está reservado');
        }
        if (await HoldRepository.findOthersOverlap(space.space_id, userId, slot.date, slot.startTime, slot.endTime, buffer, transaction)) {
            throw new ConflictError('Otro usuario está reservando este horario');
        }
        if (await HoldRepository.findOwnOverlap(space.space_id, userId, slot.date, slot.startTime, slot.endTime, transaction, excludedHoldId)) {
            throw new ConflictError('Ya tienes este horario seleccionado');
        }
        return null;
    } catch (error) {
        if (error instanceof BadRequestError || error instanceof ConflictError) return error.message;
        throw error;
    }
};

/**
 * Crea los holds que no chocan y rechaza el resto con su motivo. Todos los holds del usuario en el
 * espacio comparten una ventana: el primero la abre a +5 min y los siguientes la heredan.
 */
export const createHolds = async ({ spacePublicId, holds }: CreateHoldsInput, user: AuthenticatedUser): Promise<CreateHoldsResult> => {
    const space = await findPublishedSpace(spacePublicId);

    const result = await sequelize.transaction(async (transaction) => {
        await SpaceRepository.lockById(space.space_id, transaction);
        await HoldRepository.destroyExpired(space.space_id, transaction);

        const [current] = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
        const expiresAt = current?.expires_at ?? new Date(Date.now() + HOLD_MINUTES * 60000);
        const extensionCount = current?.extension_count ?? 0;

        const held: BookingHold[] = [];
        const rejected: CreateHoldsResult['rejected'] = [];
        for (const slot of holds) {
            const reason = await findSlotConflict(space, slot, user.user_id, transaction);
            if (reason) {
                rejected.push({ ...slot, reason });
                continue;
            }
            held.push(await HoldRepository.create({
                space_id: space.space_id, user_id: user.user_id, booking_date: slot.date,
                start_time: `${slot.startTime}:00`, end_time: `${slot.endTime}:00`,
                expires_at: expiresAt, extension_count: extensionCount,
            }, transaction));
        }

        const reference = held[0] ?? current;
        return { held, rejected, window: reference ? toWindow(reference) : null };
    });

    emitHolds(spacePublicId, 'hold:created', result.held);
    return result;
};

// Libera los holds indicados del usuario en el espacio, o todos si no se indica ninguno.
export const releaseHolds = async ({ spacePublicId, holds }: ReleaseHoldsInput, user: AuthenticatedUser): Promise<BookingHold[]> => {
    const space = await findPublishedSpace(spacePublicId);

    const released = await sequelize.transaction(async (transaction) => {
        const active = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
        const selected = holds
            ? active.filter((hold) => holds.some((slot) => isSameSlot(hold, slot)))
            : active;
        if (selected.length > 0) await HoldRepository.destroyByIds(selected.map((hold) => hold.hold_id), transaction);
        return selected;
    });

    emitHolds(spacePublicId, 'hold:released', released);
    return released;
};

// Cambia el rango de un hold propio conservando su vencimiento; si la franja nueva choca, queda como estaba.
export const resizeHold = async ({ spacePublicId, from, to }: ResizeHoldInput, user: AuthenticatedUser): Promise<BookingHold> => {
    const space = await findPublishedSpace(spacePublicId);

    const resized = await sequelize.transaction(async (transaction) => {
        await SpaceRepository.lockById(space.space_id, transaction);
        await HoldRepository.destroyExpired(space.space_id, transaction);

        const active = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
        const hold = active.find((item) => isSameSlot(item, from));
        if (!hold) throw new NotFoundError('Ese horario ya no está reservado a tu nombre');

        const reason = await findSlotConflict(space, to, user.user_id, transaction, hold.hold_id);
        if (reason) throw new ConflictError(reason);
        return HoldRepository.updateSlot(hold, to.date, `${to.startTime}:00`, `${to.endTime}:00`, transaction);
    });

    emitToSpaceDate(spacePublicId, from.date, 'hold:released', from);
    emitHolds(spacePublicId, 'hold:created', [resized]);
    return resized;
};

// Suma +2 min a la ventana de todos los holds del usuario en el espacio; una sola vez.
export const extendHolds = async ({ spacePublicId }: ExtendHoldsInput, user: AuthenticatedUser): Promise<HoldWindow> => {
    const space = await findPublishedSpace(spacePublicId);

    const { holds, window } = await sequelize.transaction(async (transaction) => {
        await SpaceRepository.lockById(space.space_id, transaction);
        const active = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
        if (active.length === 0) throw new NotFoundError('No tienes horarios reservados activos');

        const { expiresAt, extensionCount, extensionLimit } = toWindow(active[0]);
        if (extensionCount >= extensionLimit) throw new BadRequestError('Ya usaste la extensión de tiempo');

        const extended = { expiresAt: new Date(expiresAt.getTime() + EXTENSION_MINUTES * 60000), extensionCount: extensionCount + 1, extensionLimit };
        await HoldRepository.updateWindow(active.map((hold) => hold.hold_id), extended.expiresAt, extended.extensionCount, transaction);
        active.forEach((hold) => { hold.expires_at = extended.expiresAt; });
        return { holds: active, window: extended };
    });

    emitHolds(spacePublicId, 'hold:extended', holds);
    return window;
};
