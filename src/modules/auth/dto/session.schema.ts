import Joi from 'joi';

export const loginSchema = Joi.object({
    email: Joi.string()
        .email()
        .required()
        .messages({
            'string.empty': 'El correo es requerido',
            'string.email': 'El correo no es válido',
            'any.required': 'El correo es requerido',
        }),

    password: Joi.string()
        .min(6)
        .required()
        .messages({
            'string.empty': 'La contraseña es requerida',
            'string.min': 'La contraseña debe tener al menos 6 caracteres',
            'any.required': 'La contraseña es requerida',
        }),
});

export const registerBookingSchema = Joi.object({
    first_name: Joi.string().trim().min(2).max(100).required()
        .messages({
            'string.empty': 'El nombre es requerido',
            'string.min': 'El nombre debe tener al menos 2 caracteres',
            'string.max': 'El nombre no puede superar 100 caracteres',
            'any.required': 'El nombre es requerido',
        }),

    last_name: Joi.string().trim().min(2).max(100).required()
        .messages({
            'string.empty': 'El apellido es requerido',
            'string.min': 'El apellido debe tener al menos 2 caracteres',
            'string.max': 'El apellido no puede superar 100 caracteres',
            'any.required': 'El apellido es requerido',
        }),

    email: Joi.string().trim().lowercase().email().max(100).required()
        .messages({
            'string.empty': 'El correo es requerido',
            'string.email': 'El correo no es válido',
            'string.max': 'El correo no puede superar 100 caracteres',
            'any.required': 'El correo es requerido',
        }),

    password: Joi.string().min(8).max(100).required()
        .messages({
            'string.empty': 'La contraseña es requerida',
            'string.min': 'La contraseña debe tener al menos 8 caracteres',
            'string.max': 'La contraseña no puede superar 100 caracteres',
            'any.required': 'La contraseña es requerida',
        }),

    phone: Joi.string().trim().pattern(/^\d{6,20}$/).required()
        .messages({
            'string.empty': 'El teléfono es requerido',
            'string.pattern.base': 'El teléfono debe tener entre 6 y 20 dígitos',
            'any.required': 'El teléfono es requerido',
        }),

    country_id: Joi.number().integer().positive().required()
        .messages({
            'number.base': 'El país es requerido',
            'any.required': 'El país es requerido',
        }),
});

export const socialLoginSchema = Joi.object({
    credential: Joi.string().required()
        .messages({
            'string.empty': 'La credencial de la red social es requerida',
            'any.required': 'La credencial de la red social es requerida',
        }),

    country_id: Joi.number().integer().positive()
        .messages({ 'number.base': 'country_id debe ser un número' }),
});
