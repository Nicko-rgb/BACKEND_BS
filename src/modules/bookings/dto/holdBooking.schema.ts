import Joi from 'joi';
import { publicIdSchema } from '../../../shared/dto/publicId.schema';
import { dateSchema, endTimeSchema, startTimeSchema } from './booking.schema';

const MAX_HOLDS = 20;

const holdSlotSchema = Joi.object({
    date: dateSchema.required(),
    startTime: startTimeSchema.required(),
    endTime: endTimeSchema.required(),
}).custom((value: { startTime: string; endTime: string }, helpers) => (
    value.endTime <= value.startTime ? helpers.message({ custom: 'La hora de fin debe ser posterior a la de inicio' }) : value
));

const spacePublicIdSchema = publicIdSchema.required().messages({ 'any.required': 'El espacio es requerido' });

export const createHoldsSchema = Joi.object({
    spacePublicId: spacePublicIdSchema,
    holds: Joi.array().items(holdSlotSchema).min(1).max(MAX_HOLDS).required(),
});

// Sin `holds` libera todos los holds del usuario en el espacio.
export const releaseHoldsSchema = Joi.object({
    spacePublicId: spacePublicIdSchema,
    holds: Joi.array().items(holdSlotSchema).min(1).max(MAX_HOLDS),
});

export const resizeHoldSchema = Joi.object({
    spacePublicId: spacePublicIdSchema,
    from: holdSlotSchema.required(),
    to: holdSlotSchema.required(),
});

export const extendHoldsSchema = Joi.object({
    spacePublicId: spacePublicIdSchema,
});
