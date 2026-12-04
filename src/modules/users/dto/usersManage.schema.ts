
import Joi from 'joi';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';

export const listUsersQuerySchema = paginationQuerySchema.keys({
    search: Joi.string().trim().allow('').optional(),
    countryId: Joi.number().integer().positive().optional().messages({
        'number.base': 'El país no es válido',
        'number.positive': 'El país no es válido',
        'number.integer': 'El país no es válido',
    }),
    tenantId: Joi.string().guid().optional().messages({ 'string.guid': 'El grupo de empresas no es válido' }),
});

export const assignableEntitiesQuerySchema = Joi.object({
    tenantId: Joi.string().guid().optional().messages({ 'string.guid': 'El grupo de empresas no es válido' }),
});

const personSchema = Joi.object({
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

const entitiesSchema = Joi.array().items(Joi.string().guid()).unique()
    .messages({
        'string.guid': 'La empresa o sucursal no es válida',
        'array.unique': 'Hay empresas o sucursales repetidas',
    });

export const createUserSchema = personSchema.keys({
    password: Joi.string().min(8).max(100).required()
        .messages({
            'string.empty': 'La contraseña es requerida',
            'string.min': 'La contraseña debe tener al menos 8 caracteres',
            'string.max': 'La contraseña no puede superar 100 caracteres',
            'any.required': 'La contraseña es requerida',
        }),
    role_id: Joi.number().integer().positive().required()
        .messages({
            'number.base': 'El rol es requerido',
            'any.required': 'El rol es requerido',
        }),
    entities: entitiesSchema.default([]),
});

export const updateUserSchema = personSchema.keys({
    entities: entitiesSchema.optional(),
});

export const updateUserStatusSchema = Joi.object({
    is_enabled: Joi.boolean().required()
        .messages({ 'any.required': 'El estado es requerido' }),
});

export const replaceUserPermissionsSchema = Joi.object({
    keys: Joi.array().items(Joi.string().max(100)).unique().required()
        .messages({
            'array.unique': 'Hay permisos repetidos',
            'any.required': 'La lista de permisos es requerida',
        }),
});
