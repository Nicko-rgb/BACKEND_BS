import { getIO, spaceRoom } from '../../../config/socketConfig';
import logger from '../../../config/logger';
import { toErrorMessage } from '../../../shared/errors/errorUtils';
import type { Booking, BookingHold } from '../database/models';

// Franja de una reserva para los eventos: 'HH:mm' y su estado, sin ids ni datos del cliente.
export const toBookingSlot = (booking: Booking) => ({
    date: booking.booking_date,
    startTime: booking.start_time.slice(0, 5),
    endTime: booking.end_time.slice(0, 5),
    status: booking.status,
});

// Franja de un hold tal como viaja en eventos y respuestas: 'HH:mm', sin ids ni datos del usuario.
export const toHoldSlot = (hold: BookingHold) => ({
    date: hold.booking_date,
    startTime: hold.start_time.slice(0, 5),
    endTime: hold.end_time.slice(0, 5),
    expiresAt: hold.expires_at,
});

// Emite a la sala del espacio en esa fecha; un fallo del socket nunca interrumpe la operación.
export const emitToSpaceDate = (spacePublicId: string, date: string, event: string, payload: object): void => {
    try {
        getIO().to(spaceRoom(spacePublicId, date)).emit(event, payload);
    } catch (error: unknown) {
        logger.warn(`[Socket] No se pudo emitir '${event}'`, { error: toErrorMessage(error) });
    }
};
