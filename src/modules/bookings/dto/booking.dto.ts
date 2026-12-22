import type { Booking, PaymentBooking, PaymentMovement } from '../database/models';
import { summarizePayments } from '../utils/bookingPayments';
import { toMinutes } from '../utils/bookingTime';

const toMovementDto = (movement: PaymentMovement) => ({
    publicId: movement.public_id,
    concept: movement.concept,
    paymentTypeId: movement.payment_type_id,
    paymentTypeName: movement.payment_type?.name ?? null,
    isOnline: Boolean(movement.payment_gateway),
    amount: movement.amount,
    status: movement.status,
    paymentDate: movement.payment_date,
    createdAt: movement.created_at,
});

const toPaymentDto = (payment: PaymentBooking) => {
    const movements = payment.movements ?? [];
    const { paidAmount, pendingAmount } = summarizePayments(payment.total_amount, movements);

    return {
        publicId: payment.public_id,
        receiptNumber: payment.receipt_number,
        currency: payment.moneda,
        discountAmount: payment.discount_amount,
        totalAmount: payment.total_amount,
        paidAmount,
        pendingAmount: payment.status === 'CANCELED' ? '0.00' : pendingAmount,
        status: payment.status,
        movements: movements.map(toMovementDto),
    };
};

/** Reserva con su cliente y su pago; nunca credenciales ni respuestas de la pasarela. */
export const toBookingDto = (booking: Booking) => {
    const payment = booking.payment!;
    const client = payment.user;

    return {
        publicId: booking.public_id,
        bookingDate: booking.booking_date,
        startTime: booking.start_time.slice(0, 5),
        endTime: booking.end_time.slice(0, 5),
        durationMinutes: toMinutes(booking.end_time) - toMinutes(booking.start_time),
        status: booking.status,
        totalAmount: booking.total_amount,
        notes: booking.notes,
        cancellationReason: booking.cancellation_reason,
        createdAt: booking.created_at,
        client: client ? {
            publicId: client.public_id,
            firstName: client.first_name,
            lastName: client.last_name,
            phone: client.phone ?? null,
            email: client.email,
        } : null,
        payment: toPaymentDto(payment),
    };
};
