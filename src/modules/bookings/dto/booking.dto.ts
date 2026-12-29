import type { Booking, BookingHold, PaymentBooking, PaymentMovement } from '../database/models';
import { fromCents, summarizePayments, toCents } from '../utils/bookingPayments';
import { toBookingSlot, toHoldSlot } from '../utils/bookingSocket';
import { toMinutes } from '../utils/bookingTime';

const toMovementDto = (movement: PaymentMovement) => ({
    publicId: movement.public_id,
    paymentTypeId: movement.payment_type_id,
    paymentTypeName: movement.payment_type?.name ?? null,
    channel: movement.channel,
    amount: movement.amount,
    status: movement.status,
    statusReason: movement.status_reason,
    gateway: movement.payment_gateway,
    proofUrl: movement.payment_proof_url,
    proofNumber: movement.payment_proof_number,
    paymentDate: movement.payment_date,
    createdAt: movement.created_at,
});

// Reserva incluida en un pago.
const toPaymentBookingDto = (booking: Booking) => ({
    publicId: booking.public_id,
    bookingDate: booking.booking_date,
    startTime: booking.start_time.slice(0, 5),
    endTime: booking.end_time.slice(0, 5),
    status: booking.status,
    totalAmount: booking.total_amount,
});

// Un pago cancelado queda en 0: su monto se reconstruye con el precio de sus reservas menos el descuento.
const paymentAmount = (payment: PaymentBooking): string => {
    if (payment.status !== 'CANCELED' || !payment.bookings?.length) return payment.total_amount;
    const bookingsCents = payment.bookings.reduce((sum, booking) => sum + toCents(booking.total_amount), 0);
    return fromCents(Math.max(0, bookingsCents - toCents(payment.discount_amount)));
};

export const toPaymentDto = (payment: PaymentBooking) => {
    const movements = payment.movements ?? [];
    const { paidAmount, pendingAmount } = summarizePayments(payment.total_amount, movements);

    return {
        publicId: payment.public_id,
        receiptNumber: payment.receipt_number,
        currency: payment.moneda,
        discountAmount: payment.discount_amount,
        totalAmount: paymentAmount(payment),
        paidAmount,
        pendingAmount: payment.status === 'CANCELED' ? '0.00' : pendingAmount,
        status: payment.status,
        bookings: (payment.bookings ?? []).map(toPaymentBookingDto),
        movements: movements.map(toMovementDto),
    };
};

/** Ticket de un pago: emisor, cliente, totales, reservas con su espacio y movimientos cobrados. */
export const toTicketDto = (payment: PaymentBooking) => {
    const { sucursal, user: client } = payment;
    const company = sucursal?.parentCompany;

    return {
        ...toPaymentDto(payment),
        issuedAt: payment.created_at,
        issuer: {
            companyName: company?.name ?? sucursal?.name ?? null,
            document: company?.document ?? sucursal?.document ?? null,
            sucursalName: sucursal?.name ?? null,
            address: sucursal?.address ?? null,
            phone: sucursal?.phone_cell ?? null,
        },
        client: client ? {
            firstName: client.first_name, lastName: client.last_name, phone: client.phone ?? null, email: client.email,
        } : null,
        bookings: (payment.bookings ?? []).map((booking) => ({ ...toPaymentBookingDto(booking), spaceName: booking.space?.name ?? null })),
    };
};

/** Franjas ocupadas del calendario admin ordenadas por fecha y hora; los holds van sin datos de reserva. */
export const toAdminOccupancyDto = ({ bookings, holds }: { bookings: Booking[]; holds: BookingHold[] }) => [
    ...bookings.map((booking) => ({
        ...toBookingSlot(booking), type: 'BOOKING', expiresAt: null,
        publicId: booking.public_id,
        clientName: [booking.payment?.user?.first_name, booking.payment?.user?.last_name].filter(Boolean).join(' ') || null,
        status: booking.status,
        price: booking.total_amount,
        currency: booking.payment?.moneda ?? null,
    })),
    ...holds.map((hold) => ({ ...toHoldSlot(hold), type: 'HOLD', publicId: null, clientName: null, status: null, price: null, currency: null })),
].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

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
