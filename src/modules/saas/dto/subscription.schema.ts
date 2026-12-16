import Joi from 'joi';

// Datos que devuelve el Brick de MercadoPago al tokenizar la tarjeta (nunca el número).
export const paymentCardSchema = Joi.object({
    cardToken: Joi.string().trim().max(100).required()
        .messages({ 'any.required': 'El token de la tarjeta es requerido', 'string.empty': 'El token de la tarjeta es requerido' }),
    paymentMethodId: Joi.string().trim().max(30).required()
        .messages({ 'any.required': 'La marca de la tarjeta es requerida', 'string.empty': 'La marca de la tarjeta es requerida' }),
    paymentTypeId: Joi.string().valid('credit_card', 'debit_card', 'prepaid_card').allow(null).default(null)
        .messages({ 'any.only': 'El tipo de tarjeta no es válido' }),
    lastFour: Joi.string().pattern(/^\d{4}$/).required()
        .messages({ 'any.required': 'Los últimos 4 dígitos son requeridos', 'string.pattern.base': 'Los últimos 4 dígitos no son válidos' }),
    // Device ID del navegador (security.js de MercadoPago) para el antifraude.
    deviceId: Joi.string().trim().max(255).allow('', null).empty('').default(null),
});

export const updateCardSchema = paymentCardSchema;

export const purchasePlanSchema = Joi.object({
    planPublicId: Joi.string().guid().required().messages({
        'string.guid': 'El plan elegido no es válido.',
        'any.required': 'Elige un plan.',
    }),
    billingPeriod: Joi.string().valid('monthly', 'yearly').required().messages({
        'any.only': 'Elige si pagarás mensual o anual.',
        'any.required': 'Elige si pagarás mensual o anual.',
    }),
});
