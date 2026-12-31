/**
 * Reglas de dinero de un pago — funciones puras, sin BD, en céntimos enteros.
 * Saldo pendiente = total_amount - (cobros PAID - devoluciones).
 */
import { BadRequestError, ConflictError } from '../../../shared/errors/CustomErrors';
import { CLOSED_BOOKING_STATUSES, OCCUPYING_BOOKING_STATUSES } from '../interfaces/booking.interface';
import type { BookingPaymentState, BookingStatus, InitialPaymentStatus } from '../interfaces/booking.interface';

export const toCents = (amount: number | string): number => Math.round(Number(amount) * 100);
export const fromCents = (cents: number): string => (cents / 100).toFixed(2);

// Valida que el primer adelanto alcance el porcentaje mínimo de la sucursal (null = sin mínimo), redondeado al centavo hacia arriba.
export const assertMinDeposit = (totalCents: number, depositCents: number, percent: number | null, currency: string): void => {
    if (percent == null) return;
    const minCents = Math.ceil((totalCents * percent) / 100);
    if (depositCents < minCents) throw new BadRequestError(`El adelanto mínimo es ${currency} ${fromCents(minCents)} (${percent} %)`);
};

export interface CollectionPlan {
    cents: number;
    /** Estado del pago después del cobro. */
    state: BookingPaymentState;
}

// Cobro total o parcial sobre el saldo pendiente; lo que está por confirmar (comprobantes, cobros en proceso) no se puede volver a cobrar.
export const planCollection = (totalCents: number, paidCents: number, amountCents: number, awaitingCents = 0): CollectionPlan => {
    const pendingCents = totalCents - paidCents;
    if (pendingCents <= 0) throw new BadRequestError('La reserva no tiene saldo pendiente');
    if (amountCents <= 0) throw new BadRequestError('El monto debe ser mayor a 0');
    const payableCents = pendingCents - awaitingCents;
    if (payableCents <= 0) throw new BadRequestError(`El saldo pendiente (${fromCents(pendingCents)}) ya está cubierto por pagos por confirmar`);
    if (amountCents > payableCents) {
        throw new BadRequestError(awaitingCents > 0
            ? `El monto supera lo que falta pagar (${fromCents(payableCents)}): hay ${fromCents(awaitingCents)} en pagos por confirmar`
            : `El monto supera el saldo pendiente (${fromCents(pendingCents)})`);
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
    direction?: string;
}

export interface PaymentSummary {
    paidAmount: string;
    pendingAmount: string;
}

// Suma en céntimos de los movimientos con ese estado.
// Suma los movimientos del estado dado; las devoluciones (OUT) restan.
export const sumCents = (movements: PaymentLike[], status: string): number => movements
    .filter((movement) => movement.status === status)
    .reduce((sum, movement) => sum + (movement.direction === 'OUT' ? -1 : 1) * toCents(movement.amount), 0);

// Estado de cobro de un pago según lo cobrado frente a su total.
export const collectedState = (totalCents: number, paidCents: number): BookingPaymentState =>
    paidCents === 0 ? 'PENDING' : paidCents >= totalCents ? 'PAID' : 'PARTIAL';

/** Cobrado vs. pendiente de un pago a partir de sus movimientos. */
export const summarizePayments = (totalAmount: string | number, payments: PaymentLike[]): PaymentSummary => {
    const total = toCents(totalAmount);
    const paid = sumCents(payments, 'PAID');
    const pending = Math.max(0, total - paid);
    return { paidAmount: fromCents(paid), pendingAmount: fromCents(pending) };
};

/**
 * Valida que se pueda rechazar una reserva del pago: con el pago cobrado al 100% no se puede y, si ya
 * entró dinero o hay comprobantes por revisar, las otras reservas vigentes deben cubrirlo.
 */
export const assertRejectable = (
    paymentTotal: string | number,
    bookingTotal: string | number,
    movements: PaymentLike[],
    otherActiveBookings: number,
    currency: string,
): void => {
    const totalCents = toCents(paymentTotal);
    const paidCents = sumCents(movements, 'PAID');
    const awaitingCents = sumCents(movements, 'AWAITING_APPROVAL');
    const remainingCents = otherActiveBookings > 0 ? Math.max(0, totalCents - toCents(bookingTotal)) : 0;
    const money = (cents: number) => `${currency} ${fromCents(cents)}`;

    if (paidCents > 0) {
        if (paidCents >= totalCents) {
            throw new ConflictError(`No se puede rechazar la reserva: el pago ya está cobrado al 100% (${money(paidCents)}). Reembolsa primero.`);
        }
        if (otherActiveBookings === 0) {
            throw new ConflictError(`No se puede rechazar la reserva: es la única vigente del pago y ya se recibió ${money(paidCents)}. Reembolsa primero.`);
        }
        if (remainingCents < paidCents) {
            throw new ConflictError(`No se puede rechazar la reserva: ya se recibió ${money(paidCents)} y las reservas que quedarían solo suman ${money(remainingCents)}. Reembolsa primero.`);
        }
    }
    if (awaitingCents > 0 && remainingCents < paidCents + awaitingCents) {
        throw new ConflictError(`No se puede rechazar la reserva: hay un comprobante por revisar (${money(awaitingCents)}). Apruébalo o recházalo primero.`);
    }
};

/**
 * Total y estado del pago al cambiar el precio de una de sus reservas. Si sube, la diferencia queda pendiente;
 * si baja por debajo de lo cobrado, el sobrante se devuelve aparte. Con pagos por confirmar no baja de lo recibido.
 */
export const planPriceChange = (
    paymentTotal: string | number,
    oldPrice: string | number,
    newPrice: string | number,
    movements: PaymentLike[],
    currency: string,
): { totalAmount: string; status: BookingPaymentState } => {
    const totalCents = toCents(paymentTotal) - toCents(oldPrice) + toCents(newPrice);
    const paidCents = sumCents(movements, 'PAID');
    const awaitingCents = sumCents(movements, 'AWAITING_APPROVAL');
    if (awaitingCents > 0 && totalCents < paidCents + awaitingCents) {
        throw new ConflictError(`Hay ${currency} ${fromCents(awaitingCents)} en pagos por confirmar: revísalos antes de bajar el precio por debajo de lo recibido.`);
    }
    return { totalAmount: fromCents(totalCents), status: collectedState(totalCents, paidCents) };
};

/** Total y estado del pago al liberar una de sus reservas; sin reservas vigentes queda CANCELED. */
export const planRelease = (
    paymentTotal: string | number,
    bookingTotal: string | number,
    movements: PaymentLike[],
    hasActiveBookings: boolean,
): { totalAmount: string; status: BookingPaymentState } => {
    const totalCents = Math.max(0, toCents(paymentTotal) - toCents(bookingTotal));
    const status = hasActiveBookings ? collectedState(totalCents, sumCents(movements, 'PAID')) : 'CANCELED';
    return { totalAmount: fromCents(totalCents), status };
};

export interface CoverageBooking {
    booking_id: number;
    status: BookingStatus;
    total_amount: string | number;
    /** Vigente cuya hora de inicio ya pasó: cuenta como cerrada al reembolsar. */
    started?: boolean;
}

export interface FundingBooking extends CoverageBooking {
    booking_date: string;
    start_time: string;
}

const isClosed = (status: BookingStatus) => (CLOSED_BOOKING_STATUSES as readonly BookingStatus[]).includes(status);

/**
 * Reparte lo cobrado entre las reservas que ocupan: primero las cerradas, luego de la más cercana a la más lejana.
 * Devuelve las PENDING que reciben dinero, aunque sea parte de su precio.
 */
export const fundedPendingIds = (bookings: FundingBooking[], paidCents: number): number[] => {
    let remaining = paidCents;
    const funded: number[] = [];
    bookings
        .filter((booking) => (OCCUPYING_BOOKING_STATUSES as readonly BookingStatus[]).includes(booking.status))
        .sort((a, b) => Number(isClosed(b.status)) - Number(isClosed(a.status))
            || a.booking_date.localeCompare(b.booking_date) || a.start_time.localeCompare(b.start_time))
        .forEach((booking) => {
            if (remaining <= 0) return;
            if (booking.status === 'PENDING') funded.push(booking.booking_id);
            remaining -= toCents(booking.total_amount);
        });
    return funded;
};

export interface CoverageAmounts {
    missing: string;
    paid: string;
    closed: string;
}

/**
 * Lo cobrado debe cubrir el precio de las reservas cerradas (completadas, no asistidas, reprogramadas) y de las ya iniciadas.
 * Recibe las reservas y lo cobrado tal como quedarían tras la acción; `message` arma el error con los montos.
 */
export const assertClosedCovered = (
    bookings: CoverageBooking[], paidCents: number, currency: string, message: (amounts: CoverageAmounts) => string,
): void => {
    const closedCents = bookings
        .filter((booking) => isClosed(booking.status) || booking.started)
        .reduce((sum, booking) => sum + toCents(booking.total_amount), 0);
    if (paidCents >= closedCents) return;
    const money = (cents: number) => `${currency} ${fromCents(cents)}`;
    throw new ConflictError(message({ missing: money(closedCents - paidCents), paid: money(paidCents), closed: money(closedCents) }));
};
