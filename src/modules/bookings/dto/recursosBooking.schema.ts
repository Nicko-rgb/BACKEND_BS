import Joi from 'joi';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';
import { dateSchema } from './booking.schema';

const MAX_OCCUPANCY_DAYS = 62;

export const sucursalListSchema = paginationQuerySchema.keys({
    search: Joi.string().trim().max(100).allow(''),
});

// Rango de fechas inclusivo; el fin no puede ser anterior al inicio ni superar MAX_OCCUPANCY_DAYS.
export const occupancySchema = Joi.object({
    startDate: dateSchema.required().messages({ 'any.required': 'La fecha de inicio es requerida' }),
    endDate: dateSchema.required().messages({ 'any.required': 'La fecha de fin es requerida' }),
}).custom((value: { startDate: string; endDate: string }, helpers) => {
    const days = (Date.parse(value.endDate) - Date.parse(value.startDate)) / 86400000;
    if (days < 0) return helpers.message({ custom: 'La fecha de fin no puede ser anterior a la de inicio' });
    if (days >= MAX_OCCUPANCY_DAYS) return helpers.message({ custom: `El rango no puede superar ${MAX_OCCUPANCY_DAYS} días` });
    return value;
});
