/**
 * Reglas de dinero de un pago — funciones puras, sin BD, en céntimos enteros.
 * Saldo pendiente = total_amount - suma(movimientos PAID).
 */
import { BadRequestError } from '../../../shared/errors/CustomErrors';
import type { BookingPaymentState, InitialPaymentStatus } from '../interfaces/booking.interface';

export const toCents = (amount: number | string): number => Math.round(Number(amount) * 100);
export const fromCents = (cents: number): string => (cents / 100).toFixed(2);

export interface CollectionPlan {
    cents: number;
    /** Estado del pago después del cobro. */
    state: BookingPaymentState;
}

// Cobro total o parcial aplicado sobre el saldo pendiente.
export const planCollection = (totalCents: number, paidCents: number, amountCents: number): CollectionPlan => {
    const pendingCents = totalCents - paidCents;
    if (pendingCents <= 0) throw new BadRequestError('La reserva no tiene saldo pendiente');
    if (amountCents <= 0) throw new BadRequestError('El monto debe ser mayor a 0');
    if (amountCents > pendingCents) {
        throw new BadRequestError(`El monto supera el saldo pendiente (${fromCents(pendingCents)})`);
    }
    return { cents: amountCents, state: amountCents === pendingCents ? 'PAID' : 'PARTIAL' };
};

/** Cobro con el que nace una reserva manual; null si no se cobró nada. */
export const planInitialCollection = (
    status: InitialPaymentStatus,
    totalAmount: number,
    depositAmount?: number | null,
): CollectionPlan | null => {
    if (status === 'PENDING') return null;
    const total = toCents(totalAmount);
    if (status === 'PAID') return planCollection(total, 0, total);

    const deposit = toCents(depositAmount ?? 0);
    if (deposit <= 0 || deposit >= total) {
        throw new BadRequestError('El adelanto debe ser mayor a 0 y menor al precio total');
    }
    return planCollection(total, 0, deposit);
};

interface PaymentLike {
    amount: string | number;
    status: string;
}

export interface PaymentSummary {
    paidAmount: string;
    pendingAmount: string;
}

/** Cobrado vs. pendiente de un pago a partir de sus movimientos. */
export const summarizePayments = (totalAmount: string | number, payments: PaymentLike[]): PaymentSummary => {
    const total = toCents(totalAmount);
    const paid = payments
        .filter((payment) => payment.status === 'PAID')
        .reduce((sum, payment) => sum + toCents(payment.amount), 0);
    const pending = Math.max(0, total - paid);
    return { paidAmount: fromCents(paid), pendingAmount: fromCents(pending) };
};

/** Total y estado del pago al liberar una de sus reservas; sin reservas vigentes queda CANCELED. */
export const planRelease = (
    paymentTotal: string | number,
    bookingTotal: string | number,
    movements: PaymentLike[],
    hasActiveBookings: boolean,
): { totalAmount: string; status: BookingPaymentState } => {
    const totalCents = Math.max(0, toCents(paymentTotal) - toCents(bookingTotal));
    const paidCents = toCents(summarizePayments(paymentTotal, movements).paidAmount);
    const collected = paidCents === 0 ? 'PENDING' : paidCents >= totalCents ? 'PAID' : 'PARTIAL';
    return { totalAmount: fromCents(totalCents), status: hasActiveBookings ? collected : 'CANCELED' };
};
