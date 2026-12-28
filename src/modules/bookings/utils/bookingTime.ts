import { BadRequestError } from '../../../shared/errors/CustomErrors';
import { DAYS_OF_WEEK } from '../../companys/interfaces/hour.interface';
import type { DayOfWeek } from '../../companys/interfaces/hour.interface';

export const toMinutes = (time: string): number => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
};

// 'YYYY-MM-DD' → día de la semana del horario (MONDAY…SUNDAY).
export const toDayOfWeek = (date: string): DayOfWeek => DAYS_OF_WEEK[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];

interface ScheduleBlock {
    start_time: string;
    end_time: string;
    is_closed: boolean;
}

/** Permite bloques contiguos, pero nunca huecos ni bloques cerrados. */
export const assertOpenSchedule = (start: number, end: number, blocks: ScheduleBlock[]): void => {
    let coveredUntil = start;
    for (const block of [...blocks].sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))) {
        const blockStart = toMinutes(block.start_time);
        const blockEnd = toMinutes(block.end_time) || 1440;
        if (block.is_closed) {
            if (blockStart < end && blockEnd > start) throw new BadRequestError('La reserva incluye un horario cerrado');
            continue;
        }
        if (blockStart <= coveredUntil && blockEnd > coveredUntil) coveredUntil = blockEnd;
    }
    if (coveredUntil < end) throw new BadRequestError('La reserva está fuera del horario de atención del espacio');
};

/** Precio en centavos de [start, end) según la tarifa por hora de cada bloque abierto que toca. */
export const rangePriceCents = (start: number, end: number, blocks: (ScheduleBlock & { price: string })[]): number => Math.round(
    blocks.filter((block) => !block.is_closed).reduce((sum, block) => {
        const minutes = Math.min(end, toMinutes(block.end_time) || 1440) - Math.max(start, toMinutes(block.start_time));
        return sum + (Math.max(0, minutes) * Number(block.price) * 100) / 60;
    }, 0),
);

/**
 * Indica si ya llegó la fecha y hora ('HH:mm' o 'HH:mm:ss') en el reloj local del país de la sucursal,
 * nunca en el del servidor. '24:00' marca el fin del día.
 */
export const hasPassed = (date: string, time: string, timeZone: string, now = new Date()): boolean => {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
    const part = (type: string) => parts.find((item) => item.type === type)!.value;
    const today = `${part('year')}-${part('month')}-${part('day')}`;
    return date < today || (date === today && time.slice(0, 5) <= `${part('hour')}:${part('minute')}`);
};

export const assertFutureBooking = (date: string, start: string, timeZone: string): void => {
    if (hasPassed(date, start, timeZone)) throw new BadRequestError('No se pueden registrar reservas en un horario pasado');
};

// Duración permitida por el espacio, en minutos.
export const assertDuration = (start: number, end: number, minimum: number, maximum: number): void => {
    const duration = end - start;
    if (duration <= 0 || duration < minimum || duration > maximum) {
        throw new BadRequestError(`La duración debe estar entre ${minimum} y ${maximum} minutos`);
    }
};
