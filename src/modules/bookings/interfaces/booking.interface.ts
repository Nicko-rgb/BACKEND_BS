import type { CreateBookingClientInput } from '../../users/interfaces/userManageBooking.interface';

/** Reservas que todavía admiten cobros: las vigentes, nunca las cerradas o anuladas. */
export const PAYABLE_BOOKING_STATUSES = ['PENDING', 'CONFIRMED'] as const;

/** Estados que asigna un administrador; CANCELED queda para el cliente y la liberación automática. */
export const ADMIN_BOOKING_STATUSES = ['CONFIRMED', 'REJECTED'] as const;

/** Canal por el que entró un cobro, independiente del tipo de pago: portal o sucursal. */
export const PAYMENT_CHANNELS = ['ONLINE', 'PRESENCIAL'] as const;
export type PaymentChannel = typeof PAYMENT_CHANNELS[number];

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
    status: typeof ADMIN_BOOKING_STATUSES[number];
    reason?: string | null;
}
