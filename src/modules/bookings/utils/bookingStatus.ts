/**
 * Flujo de estados de una reserva — funciones puras, sin BD.
 * Cada acción del administrador declara desde qué estados se permite.
 */
import { BadRequestError } from '../../../shared/errors/CustomErrors';
import { ACTIVE_BOOKING_STATUSES, MARKABLE_BOOKING_STATUSES, RESCHEDULABLE_BOOKING_STATUSES } from '../interfaces/booking.interface';
import type { AdminBookingStatus, BookingStatus } from '../interfaces/booking.interface';
import { hasPassed } from './bookingTime';

export type BookingAction = AdminBookingStatus | 'RESCHEDULE';

const TRANSITIONS: Record<BookingAction, { from: readonly BookingStatus[]; message: string }> = {
    CONFIRMED: { from: ['PENDING'], message: 'Solo se pueden confirmar reservas pendientes' },
    COMPLETED: { from: MARKABLE_BOOKING_STATUSES, message: 'Solo se pueden marcar como completadas reservas confirmadas o reprogramadas' },
    NO_SHOW: { from: MARKABLE_BOOKING_STATUSES, message: 'Solo se pueden marcar como no asistidas reservas confirmadas o reprogramadas' },
    REJECTED: { from: ACTIVE_BOOKING_STATUSES, message: 'Solo se pueden rechazar reservas pendientes, confirmadas o reprogramadas' },
    RESCHEDULE: { from: RESCHEDULABLE_BOOKING_STATUSES, message: 'Solo se pueden reprogramar reservas pendientes, confirmadas, reprogramadas o no asistidas' },
};

export const assertTransition = (status: BookingStatus, action: BookingAction): void => {
    const { from, message } = TRANSITIONS[action];
    if (!from.includes(status)) throw new BadRequestError(message);
};

/** Completada solo después de la hora de fin; no asistió solo después de la hora de inicio. */
export const assertMarkTime = (
    status: 'COMPLETED' | 'NO_SHOW', booking: { booking_date: string; start_time: string; end_time: string }, timeZone: string,
): void => {
    if (status === 'COMPLETED') {
        const end = booking.end_time.startsWith('00:00') ? '24:00' : booking.end_time;
        if (!hasPassed(booking.booking_date, end, timeZone)) throw new BadRequestError('La reserva aún no termina: no se puede marcar como completada');
    } else if (!hasPassed(booking.booking_date, booking.start_time, timeZone)) {
        throw new BadRequestError('La reserva aún no empieza: no se puede marcar como no asistida');
    }
};

// Una confirmada o no asistida que se reprograma pasa a RESCHEDULED; la pendiente sigue pendiente.
export const rescheduledStatus = (status: BookingStatus): BookingStatus => (status === 'PENDING' ? 'PENDING' : 'RESCHEDULED');
