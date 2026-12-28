import type { Transaction } from 'sequelize';
import { BadRequestError, ConflictError } from '../../../shared/errors/CustomErrors';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as HourRepository from '../../companys/repository/hour.repository';
import * as ConfigurationRepository from '../../companys/repository/sucursalConfig.repository';
import type { Space } from '../../companys/database/models';
import { assertFutureBooking, assertOpenSchedule, toDayOfWeek, toMinutes } from '../utils/bookingTime';

export interface BookingSlot {
    date: string;
    startTime: string;
    endTime: string;
}

/**
 * Valida que la franja se pueda reservar en el espacio: futura, dentro del horario de la sucursal y de
 * los bloques del día, y sin chocar con otra reserva (con su margen). `excludedBookingId` ignora la reserva que se mueve.
 */
export const assertSlotAvailable = async (space: Space, timeZone: string, slot: BookingSlot, transaction: Transaction, excludedBookingId?: number) => {
    const start = toMinutes(slot.startTime);
    const end = toMinutes(slot.endTime);
    assertFutureBooking(slot.date, slot.startTime, timeZone);

    const config = await ConfigurationRepository.findBySucursalId(space.sucursal_id, transaction);
    if (!config?.opening_time || !config.closing_time || start < toMinutes(config.opening_time) || end > (toMinutes(config.closing_time) || 1440)) {
        throw new BadRequestError('La reserva está fuera del horario configurado de la sucursal');
    }
    assertOpenSchedule(start, end, await HourRepository.findBySpaceAndDay(space.space_id, toDayOfWeek(slot.date), transaction));

    const buffer = space.booking_buffer_minutes ?? 0;
    if (await BookingRepository.findOverlap(space.space_id, slot.date, slot.startTime, slot.endTime, transaction, buffer, excludedBookingId)) {
        throw new ConflictError('El espacio ya tiene una reserva en ese horario');
    }
};

// Ningún bloqueo temporal activo, de cualquier usuario, choca con la franja.
export const assertNoActiveHold = async (space: Space, slot: BookingSlot, transaction: Transaction) => {
    if (await BookingRepository.findActiveHold(space.space_id, slot.date, slot.startTime, slot.endTime, transaction, space.booking_buffer_minutes ?? 0)) {
        throw new ConflictError('El horario tiene un bloqueo temporal activo');
    }
};
