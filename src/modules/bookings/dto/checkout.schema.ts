import Joi from 'joi';
import { publicIdSchema } from '../../../shared/dto/publicId.schema';

// Llega como multipart: con Plin trae además el archivo `payment_proof`.
export const checkoutSchema = Joi.object({
    spacePublicId: publicIdSchema.required().messages({ 'any.required': 'El espacio es requerido' }),
    paymentTypeId: Joi.number().integer().positive().required().messages({
        'any.required': 'Elige un método de pago', 'number.base': 'El método de pago no es válido',
    }),
    proofNumber: Joi.string().trim().max(50).empty('').messages({ 'string.max': 'El número de operación admite hasta 50 caracteres' }),
    // Yape y tarjeta: token de un solo uso del SDK de Mercado Pago y datos del medio de pago.
    token: Joi.string().trim().max(255).empty(''),
    paymentMethodId: Joi.string().trim().max(50).empty(''),
    installments: Joi.number().integer().min(1).max(36),
    issuerId: Joi.string().trim().max(50).empty(''),
    payerEmail: Joi.string().trim().email().max(150).empty('').messages({ 'string.email': 'El correo del pagador no es válido' }),
});
