import Joi from 'joi';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';
import { dateSchema } from './booking.schema';

const MAX_OCCUPANCY_DAYS = 62;

// Código de recibo: 8 caracteres del alfabeto de idReceipt (sin 0, 1, I, L, O).
export const ticketParamsSchema = Joi.object({
    receiptNumber: Joi.string().pattern(/^[2-9A-HJKMNP-Z]{8}$/).required().messages({ 'string.pattern.base': 'El código del recibo no es válido' }),
});

export const sucursalListSchema = paginationQuerySchema.keys({
    search: Joi.string().trim().max(100).allow(''),
});

const dateRange = {
    startDate: dateSchema.required().messages({ 'any.required': 'La fecha de inicio es requerida' }),
    endDate: dateSchema.required().messages({ 'any.required': 'La fecha de fin es requerida' }),
};

// El fin no puede ser anterior al inicio ni superar MAX_OCCUPANCY_DAYS.
const assertDateRange = (value: { startDate: string; endDate: string }, helpers: Joi.CustomHelpers) => {
    const days = (Date.parse(value.endDate) - Date.parse(value.startDate)) / 86400000;
    if (days < 0) return helpers.message({ custom: 'La fecha de fin no puede ser anterior a la de inicio' });
    if (days >= MAX_OCCUPANCY_DAYS) return helpers.message({ custom: `El rango no puede superar ${MAX_OCCUPANCY_DAYS} días` });
    return value;
};

export const occupancySchema = Joi.object(dateRange).custom(assertDateRange);

/** Ocupación del panel: `showAll` suma las reservas canceladas y rechazadas. */
export const adminOccupancySchema = Joi.object({ ...dateRange, showAll: Joi.boolean().default(false) }).custom(assertDateRange);
