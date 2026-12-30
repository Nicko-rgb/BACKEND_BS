import Joi from 'joi';
import { publicIdSchema } from '../../../shared/dto/publicId.schema';

// Método de pago y sus datos; llega como multipart: con Plin trae además el archivo `payment_proof`.
const paymentDetailsFields = {
    paymentTypeId: Joi.number().integer().positive().required().messages({
        'any.required': 'Elige un método de pago', 'number.base': 'El método de pago no es válido',
    }),
    amount: Joi.number().positive().precision(2).messages({
        'number.base': 'El monto a pagar debe ser un número',
        'number.positive': 'El monto a pagar debe ser mayor a 0',
        'number.precision': 'El monto a pagar admite hasta 2 decimales',
    }),
    proofNumber: Joi.string().trim().max(50).empty('').messages({ 'string.max': 'El número de operación admite hasta 50 caracteres' }),
    // Yape y tarjeta: token de un solo uso del SDK de Mercado Pago y datos del medio de pago.
    token: Joi.string().trim().max(255).empty(''),
    paymentMethodId: Joi.string().trim().max(50).empty(''),
    installments: Joi.number().integer().min(1).max(36),
    issuerId: Joi.string().trim().max(50).empty(''),
    payerEmail: Joi.string().trim().email().max(150).empty('').messages({ 'string.email': 'El correo del pagador no es válido' }),
};

export const checkoutSchema = Joi.object({
    spacePublicId: publicIdSchema.required().messages({ 'any.required': 'El espacio es requerido' }),
    ...paymentDetailsFields,
});

export const balancePaymentSchema = Joi.object(paymentDetailsFields);
