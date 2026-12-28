import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import { BadRequestError, ConflictError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import * as HoldRepository from '../repository/holdBooking.repository';
import * as SpaceRepository from '../../companys/repository/space.repository';
import type { Space } from '../../companys/database/models';
import type { BookingHold } from '../database/models';
import { findPublishedSpace } from './recursosBooking.service';
import { assertSlotAvailable } from './bookingSlot.service';
import { assertDuration, toMinutes } from '../utils/bookingTime';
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

/** Valida una franja contra duración, disponibilidad del espacio y holds; devuelve el motivo del rechazo o null. */
const findSlotConflict = async (space: Space, slot: HoldSlotInput, userId: number, transaction: Transaction, excludedIds: number[] = []): Promise<string | null> => {
    try {
        assertDuration(toMinutes(slot.startTime), toMinutes(slot.endTime), space.minimum_booking_minutes, space.maximum_booking_minutes);
        await assertSlotAvailable(space, space.sucursal!.country!.time_zone, slot, transaction);

        if (await HoldRepository.findOthersOverlap(space.space_id, userId, slot.date, slot.startTime, slot.endTime, transaction)) {
            throw new ConflictError('Otro usuario está reservando este horario');
        }
        if (await HoldRepository.findOwnOverlap(space.space_id, userId, slot.date, slot.startTime, slot.endTime, transaction, excludedIds)) {
            throw new ConflictError('Ya tienes este horario seleccionado');
        }
        return null;
    } catch (error) {
        if (error instanceof BadRequestError || error instanceof ConflictError) return error.message;
        throw error;
    }
};

/** Une la franja con los holds propios pegados a ella y valida el bloque resultante; `excludedIds` son holds propios que no cuentan. */
const resolveSlot = async (space: Space, slot: HoldSlotInput, userId: number, transaction: Transaction, excludedIds: number[] = []) => {
    const touching = await HoldRepository.findOwnTouching(space.space_id, userId, slot.date, slot.startTime, slot.endTime, transaction, excludedIds);
    const slots = [slot, ...touching.map(toHoldSlot)];
    const merged: HoldSlotInput = {
        date: slot.date,
        startTime: slots.map((item) => item.startTime).sort()[0],
        endTime: slots.map((item) => item.endTime).sort().at(-1)!,
    };
    const reason = await findSlotConflict(space, merged, userId, transaction, [...excludedIds, ...touching.map((hold) => hold.hold_id)]);
    return { merged, touching, reason: reason && touching.length > 0 ? `${reason} (al unirse con tu horario contiguo)` : reason };
};

// Deja un solo hold con el rango unido: borra los pegados y actualiza el que se conserva.
const mergeInto = async (hold: BookingHold, touching: BookingHold[], merged: HoldSlotInput, transaction: Transaction) => {
    const absorbed = touching.filter((item) => item.hold_id !== hold.hold_id);
    if (absorbed.length > 0) await HoldRepository.destroyByIds(absorbed.map((item) => item.hold_id), transaction);
    return HoldRepository.updateSlot(hold, merged.date, `${merged.startTime}:00`, `${merged.endTime}:00`, transaction);
};

/**
 * Crea los holds que no chocan y rechaza el resto con su motivo; una franja pegada a otra propia se une en un solo hold.
 * Todos los holds del usuario en el espacio comparten una ventana: el primero la abre a +5 min y los siguientes la heredan.
 */
export const createHolds = async ({ spacePublicId, holds }: CreateHoldsInput, user: AuthenticatedUser): Promise<CreateHoldsResult> => {
    const space = await findPublishedSpace(spacePublicId);

    const result = await sequelize.transaction(async (transaction) => {
        await SpaceRepository.lockById(space.space_id, transaction);
        await HoldRepository.destroyExpired(space.space_id, transaction);

        const [current] = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
        const expiresAt = current?.expires_at ?? new Date(Date.now() + HOLD_MINUTES * 60000);
        const extensionCount = current?.extension_count ?? 0;

        // Holds resultantes por id; los que se unen a otro salen del mapa.
        const held = new Map<number, BookingHold>();
        const replaced: ReturnType<typeof toHoldSlot>[] = [];
        const rejected: CreateHoldsResult['rejected'] = [];
        for (const slot of holds) {
            const { merged, touching, reason } = await resolveSlot(space, slot, user.user_id, transaction);
            if (reason) {
                rejected.push({ ...slot, reason });
                continue;
            }
            if (touching.length === 0) {
                const hold = await HoldRepository.create({
                    space_id: space.space_id, user_id: user.user_id, booking_date: slot.date,
                    start_time: `${slot.startTime}:00`, end_time: `${slot.endTime}:00`,
                    expires_at: expiresAt, extension_count: extensionCount,
                }, transaction);
                held.set(hold.hold_id, hold);
                continue;
            }
            touching.filter((hold) => !held.has(hold.hold_id)).forEach((hold) => replaced.push(toHoldSlot(hold)));
            touching.forEach((hold) => held.delete(hold.hold_id));
            const hold = await mergeInto(touching[0], touching, merged, transaction);
            held.set(hold.hold_id, hold);
        }

        const reference = held.values().next().value ?? current;
        return { held: [...held.values()], replaced, rejected, window: reference ? toWindow(reference) : null };
    });

    result.replaced.forEach((slot) => emitToSpaceDate(spacePublicId, slot.date, 'hold:released', slot));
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

// Cambia el rango de un hold propio conservando su vencimiento; si queda pegado a otro propio se unen. Si choca, queda como estaba.
export const resizeHold = async ({ spacePublicId, from, to }: ResizeHoldInput, user: AuthenticatedUser): Promise<BookingHold> => {
    const space = await findPublishedSpace(spacePublicId);

    const resized = await sequelize.transaction(async (transaction) => {
        await SpaceRepository.lockById(space.space_id, transaction);
        await HoldRepository.destroyExpired(space.space_id, transaction);

        const active = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
        const hold = active.find((item) => isSameSlot(item, from));
        if (!hold) throw new NotFoundError('Ese horario ya no está reservado a tu nombre');

        const { merged, touching, reason } = await resolveSlot(space, to, user.user_id, transaction, [hold.hold_id]);
        if (reason) throw new ConflictError(reason);
        return { hold: await mergeInto(hold, touching, merged, transaction), replaced: touching.map(toHoldSlot) };
    });

    [from, ...resized.replaced].forEach((slot) => emitToSpaceDate(spacePublicId, slot.date, 'hold:released', slot));
    emitHolds(spacePublicId, 'hold:created', [resized.hold]);
    return resized.hold;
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
