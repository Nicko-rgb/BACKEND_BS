import Joi from 'joi';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';
import { publicIdSchema } from '../../../shared/dto/publicId.schema';
import { PROFILE_FIELDS } from './user.schema';
import type { ManagedRole } from '../../../shared/utils/roleHierarchy';

const DOCUMENT_TYPE_VALUES = ['IDENTITY_CARD', 'PASSPORT', 'LICENSE', 'OTHER'];

// Query del catálogo global de usuarios — page/limit + search (nombre o correo) + filtros exactos
// opcionales por rol y país.
export const listUsersQuerySchema = paginationQuerySchema.keys({
    search: Joi.string().trim().max(150).allow('')
        .messages({ 'string.max': 'La búsqueda no puede superar 150 caracteres' }),

    role: Joi.string().trim().max(50).allow('')
        .messages({ 'string.max': 'El rol no es válido' }),

    countryId: Joi.number().integer().positive()
        .messages({
            'number.base': 'El país seleccionado no es válido',
            'number.integer': 'El país seleccionado no es válido',
            'number.positive': 'El país seleccionado no es válido',
        }),
});

// ── Campos ──────────────────────────────────────────────────────────────────────────────────

const PERSONAL_CREATE = {
    first_name: PROFILE_FIELDS.first_name.required()
        .messages({ 'string.empty': 'El nombre es requerido', 'any.required': 'El nombre es requerido' }),
    last_name: PROFILE_FIELDS.last_name.required()
        .messages({ 'string.empty': 'El apellido es requerido', 'any.required': 'El apellido es requerido' }),
    date_birth: PROFILE_FIELDS.date_birth.allow(''),
    phone: Joi.string().trim().max(20).required()
        .messages({
            'string.empty': 'El teléfono celular es requerido',
            'string.max': 'El teléfono no puede superar 20 caracteres',
            'any.required': 'El teléfono celular es requerido',
        }),
};

// Roles con acceso al panel admin (system, super_admin, administrador, empleado): correo,
// contraseña y documento obligatorios.
const ADMIN_ACCESS_CREATE = {
    email: Joi.string().trim().email().required()
        .messages({
            'string.empty': 'El correo es requerido',
            'string.email': 'El correo no es válido',
            'any.required': 'El correo es requerido',
        }),
    password: Joi.string().min(8).max(100).required()
        .messages({
            'string.empty': 'La contraseña es requerida',
            'string.min': 'La contraseña debe tener al menos 8 caracteres',
            'string.max': 'La contraseña no puede superar 100 caracteres',
            'any.required': 'La contraseña es requerida',
        }),
    country_id: PROFILE_FIELDS.country_id.required()
        .messages({ 'any.required': 'El país es requerido' }),
    document_type: Joi.string().valid(...DOCUMENT_TYPE_VALUES).required()
        .messages({ 'any.only': 'Tipo de documento no válido', 'any.required': 'El tipo de documento es requerido' }),
    document_number: Joi.string().trim().max(50).required()
        .messages({
            'string.empty': 'El número de documento es requerido',
            'string.max': 'El número de documento no puede superar 50 caracteres',
            'any.required': 'El número de documento es requerido',
        }),
};

// Cliente (puede ser invitado): solo el país es obligatorio.
const CLIENT_ACCESS_CREATE = {
    email: PROFILE_FIELDS.email,
    password: Joi.string().min(8).max(100).allow('', null)
        .messages({
            'string.min': 'La contraseña debe tener al menos 8 caracteres',
            'string.max': 'La contraseña no puede superar 100 caracteres',
        }),
    country_id: PROFILE_FIELDS.country_id.required()
        .messages({ 'any.required': 'El país es requerido' }),
    document_type: PROFILE_FIELDS.document_type,
    document_number: PROFILE_FIELDS.document_number,
};

const SUCURSAL_ROLE = Joi.string().valid('administrador', 'empleado')
    .messages({ 'any.only': 'El rol debe ser administrador o empleado' });

const entityList = (label: string) => Joi.array().items(publicIdSchema).unique()
    .messages({
        'array.base': `Las ${label} no son válidas`,
        'array.unique': `Hay ${label} repetidas`,
        'string.guid': `Alguna de las ${label} seleccionadas no es válida`,
    });

// Asignación a empresas y sucursales del tenant, por public_id — viajan siempre juntas.
export const ASSIGNMENT_FIELDS = {
    companies: entityList('empresas'),
    sucursales: entityList('sucursales'),
};

const ASSIGNMENT_PAIR = ['companies', 'sucursales'] as const;

// Reasignación del dueño del tenant sobre sí mismo — reemplaza todas sus asignaciones del tenant.
export const updateOwnAssignmentsSchema = Joi.object({
    companies: ASSIGNMENT_FIELDS.companies.required().messages({ 'any.required': 'Las empresas son requeridas' }),
    sucursales: ASSIGNMENT_FIELDS.sucursales.required().messages({ 'any.required': 'Las sucursales son requeridas' }),
});

const PROFILE_UPDATE = {
    ...PROFILE_FIELDS,
    date_birth: PROFILE_FIELDS.date_birth.allow(''),
    is_enabled: Joi.boolean()
        .messages({ 'boolean.base': 'Habilitado debe ser verdadero o falso' }),
};

// En los roles con acceso al panel el correo es el usuario de login — no se puede vaciar.
const ADMIN_EMAIL_UPDATE = {
    email: Joi.string().trim().email()
        .messages({ 'string.empty': 'El correo es requerido', 'string.email': 'El correo no es válido' }),
};

const partialUpdate = (keys: Joi.PartialSchemaMap) => Joi.object(keys).min(1).messages({
    'object.min': 'Debe enviar al menos un campo para actualizar',
    'object.and': 'Las empresas y sucursales asignadas se envían juntas',
});

// ── Schemas por rol ─────────────────────────────────────────────────────────────────────────

const assignableCreate = Joi.object({ ...PERSONAL_CREATE, ...ADMIN_ACCESS_CREATE, ...ASSIGNMENT_FIELDS })
    .and(...ASSIGNMENT_PAIR)
    .messages({ 'object.and': 'Las empresas y sucursales asignadas se envían juntas' });

export const createUserSchemas: Record<ManagedRole, Joi.ObjectSchema> = {
    system: Joi.object({ ...PERSONAL_CREATE, ...ADMIN_ACCESS_CREATE }),
    super_admin: assignableCreate,
    administrador: assignableCreate,
    empleado: assignableCreate,
    cliente: Joi.object({ ...PERSONAL_CREATE, ...CLIENT_ACCESS_CREATE }),
};

export const updateUserSchemas: Record<ManagedRole, Joi.ObjectSchema> = {
    system: partialUpdate({ ...PROFILE_UPDATE, ...ADMIN_EMAIL_UPDATE }),
    super_admin: partialUpdate({ ...PROFILE_UPDATE, ...ADMIN_EMAIL_UPDATE, ...ASSIGNMENT_FIELDS }).and(...ASSIGNMENT_PAIR),
    administrador: partialUpdate({ ...PROFILE_UPDATE, ...ADMIN_EMAIL_UPDATE, role: SUCURSAL_ROLE, ...ASSIGNMENT_FIELDS }).and(...ASSIGNMENT_PAIR),
    empleado: partialUpdate({ ...PROFILE_UPDATE, ...ADMIN_EMAIL_UPDATE, role: SUCURSAL_ROLE, ...ASSIGNMENT_FIELDS }).and(...ASSIGNMENT_PAIR),
    cliente: partialUpdate(PROFILE_UPDATE),
};
