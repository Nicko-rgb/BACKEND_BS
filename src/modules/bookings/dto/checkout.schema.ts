import Joi from 'joi';
import { publicIdSchema } from '../../../shared/dto/publicId.schema';

// Llega como multipart: con Plin trae además el archivo `payment_proof`.
export const checkoutSchema = Joi.object({
    spacePublicId: publicIdSchema.required().messages({ 'any.required': 'El espacio es requerido' }),
    paymentTypeId: Joi.number().integer().positive().required().messages({
        'any.required': 'Elige un método de pago', 'number.base': 'El método de pago no es válido',
    }),
    proofNumber: Joi.string().trim().max(50).empty('').messages({ 'string.max': 'El número de operación admite hasta 50 caracteres' }),
});
