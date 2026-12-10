import Joi from 'joi';

const pageKey = Joi.string().trim().max(100).pattern(/^page_[a-z0-9_]+$/).required()
    .messages({
        'string.empty': 'La página es requerida',
        'string.max': 'La página no puede superar 100 caracteres',
        'string.pattern.base': 'La página no es válida',
        'any.required': 'La página es requerida',
    });

export const pageTourQuerySchema = Joi.object({ pageKey });

export const completePageTourSchema = Joi.object({ pageKey });
