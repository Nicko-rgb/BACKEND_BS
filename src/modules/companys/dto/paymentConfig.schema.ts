import Joi from 'joi';

// Datos con los que Mercado Pago devuelve al usuario al panel tras autorizar.
export const connectMercadoPagoSchema = Joi.object({
    code: Joi.string().trim().max(500).required().messages({
        'any.required': 'Falta el código de autorización de Mercado Pago',
        'string.empty': 'Falta el código de autorización de Mercado Pago',
    }),

    state: Joi.string().trim().max(2000).required().messages({
        'any.required': 'Falta el identificador de la conexión',
        'string.empty': 'Falta el identificador de la conexión',
    }),
});

export const manualPaymentAccountSchema = Joi.object({
    account_name: Joi.string().trim().max(200).required().messages({
        'string.base': 'Ingrese un nombre de cuenta válido',
        'string.empty': 'Ingrese el nombre de la cuenta',
        'string.max': 'El nombre de la cuenta no puede superar los 200 caracteres',
        'any.required': 'Ingrese el nombre de la cuenta',
    }),

    account_number: Joi.string().trim().max(50).required().messages({
        'string.base': 'Ingrese un número de cuenta válido',
        'string.empty': 'Ingrese el número de cuenta',
        'string.max': 'El número de cuenta no puede superar los 50 caracteres',
        'any.required': 'Ingrese el número de cuenta',
    }),

    account_alias: Joi.string().trim().max(150).allow('', null).messages({
        'string.base': 'Ingrese un alias válido',
        'string.max': 'El alias no puede superar los 150 caracteres',
    }),

    qr_url: Joi.forbidden().messages({
        'any.unknown': 'Adjunte una imagen del código QR en lugar de un enlace',
    }),

    remove_qr: Joi.boolean().default(false).messages({
        'boolean.base': 'La opción para eliminar el código QR no es válida',
    }),

    bank_name: Joi.string().trim().max(100).allow('', null).messages({
        'string.base': 'Ingrese un nombre de banco válido',
        'string.max': 'El nombre del banco no puede superar los 100 caracteres',
    }),
});