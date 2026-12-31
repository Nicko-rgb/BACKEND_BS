import Joi from 'joi';
import { ADMIN_BOOKING_STATUSES, ADMIN_MOVEMENT_STATUSES, INITIAL_PAYMENT_STATUSES, PAYMENT_CHANNELS } from '../interfaces/booking.interface';

// Importe positivo con hasta 2 decimales; `strict` no acepta strings numéricos.
const amountSchema = (label: string) => Joi.number().positive().max(99999999.99).precision(2).strict().messages({
    'number.base': `${label} debe ser un número`,
    'number.positive': `${label} debe ser mayor a 0`,
    'number.max': `${label} no puede superar 99999999.99`,
    'number.precision': `${label} admite hasta 2 decimales`,
    'any.required': `${label} es requerido`,
});

const paymentTypeIdSchema = Joi.number().integer().positive().messages({
    'number.base': 'Selecciona un tipo de pago válido',
    'number.integer': 'Selecciona un tipo de pago válido',
    'number.positive': 'Selecciona un tipo de pago válido',
    'any.required': 'El tipo de pago es requerido',
});

const channelSchema = Joi.string().valid(...PAYMENT_CHANNELS).messages({
    'any.only': 'El canal debe ser ONLINE o PRESENCIAL',
    'any.required': 'El canal es requerido',
});

// DATEONLY debe seguir siendo string: se valida la fecha sin convertirla a la zona del servidor.
export const dateSchema = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom((value: string, helpers) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (value.startsWith('0000-') || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        return helpers.message({ custom: 'La fecha debe ser válida y tener formato YYYY-MM-DD' });
    }
    return value;
});

export const startTimeSchema = Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/);
export const endTimeSchema = Joi.string().pattern(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/);

// La hora de fin debe ser posterior al inicio; '24:00' cierra el día.
const TIME_ORDER_MESSAGE = 'La hora de fin debe ser posterior al inicio; usa 24:00 para el fin del día';

export const bookingClientSchema = Joi.object({
    first_name: Joi.string().trim().min(2).max(100).required(),
    last_name: Joi.string().trim().min(2).max(100).required(),
    phone: Joi.string().trim().max(20).pattern(/^\+?[0-9][0-9 ()-]*$/).required(),
    email: Joi.string().trim().email().max(100).allow('', null),
});

export const createManualBookingSchema = Joi.object({
    client: bookingClientSchema.required(),
    booking_date: dateSchema.required(),
    start_time: startTimeSchema.required(),
    end_time: endTimeSchema.required(),
    total_amount: amountSchema('El precio total').required(),
    // PENDING: nada cobrado · DEPOSIT: adelanto cobrado · PAID: total cobrado.
    payment_status: Joi.string().valid(...INITIAL_PAYMENT_STATUSES).default('PENDING').messages({
        'any.only': 'El estado del pago debe ser PENDING, DEPOSIT o PAID',
    }),
    payment_type_id: Joi.when('payment_status', {
        is: 'PENDING',
        then: Joi.forbidden().messages({ 'any.unknown': 'El tipo de pago solo se envía cuando se cobró dinero' }),
        otherwise: paymentTypeIdSchema.required(),
    }),
    channel: Joi.when('payment_status', {
        is: 'PENDING',
        then: Joi.forbidden().messages({ 'any.unknown': 'El canal solo se envía cuando se cobró dinero' }),
        otherwise: channelSchema.required(),
    }),
    deposit_amount: Joi.when('payment_status', {
        is: 'DEPOSIT',
        then: amountSchema('El adelanto').required(),
        otherwise: Joi.forbidden().messages({ 'any.unknown': 'El adelanto solo se envía cuando el pago es DEPOSIT' }),
    }),
    notes: Joi.string().trim().max(2000).allow('', null),
}).custom((value, helpers) => {
    if (value.end_time <= value.start_time) return helpers.message({ custom: TIME_ORDER_MESSAGE });
    if (value.payment_status === 'DEPOSIT' && Math.round(value.deposit_amount * 100) >= Math.round(value.total_amount * 100)) {
        return helpers.message({ custom: 'El adelanto debe ser menor al precio total; si se cobró todo, registra el pago como completo' });
    }
    return value;
});

/** Cobro posterior de una reserva: el saldo completo o una parte de él. */
export const registerBookingPaymentSchema = Joi.object({
    amount: amountSchema('El monto').required(),
    payment_type_id: paymentTypeIdSchema.required(),
    channel: channelSchema.required(),
});

/** Devolución del sobrante cobrado: el monto lo calcula el backend. */
export const returnSurplusSchema = Joi.object({
    payment_type_id: paymentTypeIdSchema.required(),
    channel: channelSchema.required(),
    reason: Joi.string().trim().max(500).allow('', null),
});

/** Cambio de estado por un administrador; el motivo solo aplica al rechazo. */
export const updateBookingStatusSchema = Joi.object({
    status: Joi.string().valid(...ADMIN_BOOKING_STATUSES).required().messages({
        'any.only': 'El estado debe ser CONFIRMED, COMPLETED, NO_SHOW o REJECTED',
        'any.required': 'El estado es requerido',
    }),
    reason: Joi.when('status', {
        is: 'REJECTED',
        then: Joi.string().trim().max(500).allow('', null),
        otherwise: Joi.forbidden().messages({ 'any.unknown': 'El motivo solo se envía al rechazar' }),
    }),
});

/** Cambio de estado de un movimiento; el motivo solo aplica al rechazo del comprobante. */
export const updateMovementStatusSchema = Joi.object({
    status: Joi.string().valid(...ADMIN_MOVEMENT_STATUSES).required().messages({
        'any.only': 'El estado debe ser PAID, FAILED o REFUNDED',
        'any.required': 'El estado es requerido',
    }),
    reason: Joi.when('status', {
        is: Joi.valid('FAILED', 'REFUNDED'),
        then: Joi.string().trim().max(500).allow('', null),
        otherwise: Joi.forbidden().messages({ 'any.unknown': 'El motivo solo se envía al rechazar o reembolsar' }),
    }),
});

/** Fecha, horas y precio con los que queda la reserva; se envían todos, cambien o no. */
export const rescheduleBookingSchema = Joi.object({
    booking_date: dateSchema.required().messages({ 'any.required': 'La fecha es requerida' }),
    start_time: startTimeSchema.required(),
    end_time: endTimeSchema.required(),
    total_amount: amountSchema('El precio').required(),
}).custom((value, helpers) => (value.end_time <= value.start_time ? helpers.message({ custom: TIME_ORDER_MESSAGE }) : value));
