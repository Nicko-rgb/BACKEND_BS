import type { CreateBookingClientInput } from '../../users/interfaces/userManageBooking.interface';

export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'RESCHEDULED' | 'CANCELED' | 'COMPLETED' | 'NO_SHOW' | 'REJECTED';

/** Vigentes: todavía se pueden rechazar. */
export const ACTIVE_BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'RESCHEDULED'] as const;

/** Conservan su horario y su precio en el pago. */
export const OCCUPYING_BOOKING_STATUSES = [...ACTIVE_BOOKING_STATUSES, 'COMPLETED', 'NO_SHOW'] as const;

/** Admiten cobros: las vigentes y las completadas (el saldo puede pagarse al terminar). */
export const PAYABLE_BOOKING_STATUSES = [...ACTIVE_BOOKING_STATUSES, 'COMPLETED'] as const;

/** Se pueden reprogramar y pasan a RESCHEDULED; la pendiente primero se confirma. */
export const RESCHEDULABLE_BOOKING_STATUSES = ['CONFIRMED', 'RESCHEDULED', 'NO_SHOW'] as const;

/** Cerradas: comprometen dinero; lo cobrado del pago debe cubrir su precio. */
export const CLOSED_BOOKING_STATUSES = ['COMPLETED', 'NO_SHOW', 'RESCHEDULED'] as const;

/** Se pueden marcar como completadas o no asistidas. */
export const MARKABLE_BOOKING_STATUSES = ['CONFIRMED', 'RESCHEDULED'] as const;

/** Estados que asigna un administrador; CANCELED queda para el cliente y la liberación automática. */
export const ADMIN_BOOKING_STATUSES = ['CONFIRMED', 'COMPLETED', 'NO_SHOW', 'REJECTED'] as const;
export type AdminBookingStatus = typeof ADMIN_BOOKING_STATUSES[number];

export type MovementStatus = 'AWAITING_APPROVAL' | 'PAID' | 'FAILED' | 'CANCELED' | 'REFUNDED';

/** Cambios de un movimiento desde el panel: aprobar (PAID) o rechazar (FAILED) un comprobante, reembolsar (REFUNDED) un cobro. */
export const ADMIN_MOVEMENT_STATUSES = ['PAID', 'FAILED', 'REFUNDED'] as const;

/** Canal por el que entró un cobro, independiente del tipo de pago: portal o sucursal. */
export const PAYMENT_CHANNELS = ['ONLINE', 'PRESENCIAL'] as const;
export type PaymentChannel = typeof PAYMENT_CHANNELS[number];

/** Origen de un cobro: CHECKOUT nace con las reservas (su rechazo las anula); BALANCE paga el saldo (su rechazo solo falla el cobro). */
export const MOVEMENT_ORIGINS = ['CHECKOUT', 'BALANCE'] as const;
export type MovementOrigin = typeof MOVEMENT_ORIGINS[number];

export const MOVEMENT_DIRECTIONS = ['IN', 'OUT'] as const;
export type MovementDirection = typeof MOVEMENT_DIRECTIONS[number];

/**
 * Cómo llega el pago al registrar la reserva manual:
 *   PENDING → no se cobró nada; todo el total queda pendiente.
 *   DEPOSIT → se cobró un adelanto (`deposit_amount`); el resto queda pendiente.
 *   PAID    → se cobró el total.
 */
export const INITIAL_PAYMENT_STATUSES = ['PENDING', 'DEPOSIT', 'PAID'] as const;
export type InitialPaymentStatus = typeof INITIAL_PAYMENT_STATUSES[number];

/** Estado del pago: el cobro según sus movimientos, o CANCELED si se cancelaron todas sus reservas. */
export type BookingPaymentState = 'PENDING' | 'PARTIAL' | 'PAID' | 'CANCELED';

export interface CreateManualBookingInput {
    client: CreateBookingClientInput;
    booking_date: string;
    start_time: string;
    end_time: string;
    total_amount: number;
    /** Solo si se cobró algo (`DEPOSIT` o `PAID`). */
    payment_type_id?: number;
    /** Solo si se cobró algo (`DEPOSIT` o `PAID`). */
    channel?: PaymentChannel;
    payment_status: InitialPaymentStatus;
    /** Solo con `payment_status = DEPOSIT`: mayor a 0 y menor al total. */
    deposit_amount?: number | null;
    notes?: string | null;
}

/** Cobro posterior de una reserva (saldo completo o una parte de él). */
export interface RegisterBookingPaymentInput {
    amount: number;
    payment_type_id: number;
    channel: PaymentChannel;
}

export interface UpdateBookingStatusInput {
    status: AdminBookingStatus;
    reason?: string | null;
}

export interface ReturnSurplusInput {
    payment_type_id: number;
    channel: PaymentChannel;
    reason?: string | null;
}

export interface UpdateMovementStatusInput {
    status: typeof ADMIN_MOVEMENT_STATUSES[number];
    reason?: string | null;
}

export interface RescheduleBookingInput {
    booking_date: string;
    start_time: string;
    end_time: string;
    total_amount: number;
}
