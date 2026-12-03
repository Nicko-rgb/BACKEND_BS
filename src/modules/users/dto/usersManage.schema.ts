
import Joi from "joi";
import { paginationQuerySchema } from "../../../shared/dto/pagination.schema";

export const listUsersQuerySchema = paginationQuerySchema.keys({
    search: Joi.string().trim().allow('').optional(),
    countryId: Joi.number().integer().positive().optional().messages({
        'number.base': 'El país no es válido',
        'number.positive': 'El país no es válido',
        'number.integer': 'El país no es válido',
    })
})

export const createSystemUserSchema = Joi.object({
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
    email: Joi.string().trim().email().max(100).required()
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
    phone: Joi.string().trim().max(20).required()
        .messages({
            'string.empty': 'El teléfono es requerido',
            'string.max': 'El teléfono no puede superar 20 caracteres',
            'any.required': 'El teléfono es requerido',
        }),
    country_id: Joi.number().integer().positive().required()
        .messages({
            'number.base': 'El país es requerido',
            'number.integer': 'El país no es válido',
            'number.positive': 'El país no es válido',
            'any.required': 'El país es requerido',
        }),
    document_type: Joi.string().valid('IDENTITY_CARD', 'PASSPORT', 'LICENSE', 'OTHER').required()
        .messages({
            'any.only': 'Tipo de documento no válido',
            'any.required': 'El tipo de documento es requerido',
        }),
    document_number: Joi.string().trim().max(50).required()
        .messages({
            'string.empty': 'El número de documento es requerido',
            'string.max': 'El número de documento no puede superar 50 caracteres',
            'any.required': 'El número de documento es requerido',
        }),
    date_birth: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow('', null)
        .messages({ 'string.pattern.base': 'Formato de fecha inválido, usar YYYY-MM-DD' }),
});

// Mismos campos del alta; la contraseña se descarta.
export const updateUserSchema = createSystemUserSchema.keys({ password: Joi.any().strip() });
