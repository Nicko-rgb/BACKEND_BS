import Joi from 'joi';
import { newCompanySchema, newOwnerSchema, planSelectionSchema } from '../../companys/dto/company.schema';
import { paymentCardSchema } from './subscription.schema';

const leadUuidSchema = Joi.string().guid().messages({ 'string.guid': 'El seguimiento del checkout no es válido' });

export const checkoutSchema = Joi.object({
    company: newCompanySchema.required().messages({ 'any.required': 'Los datos de la empresa son requeridos' }),
    owner: newOwnerSchema.fork('country_id', (field) => field.optional().strip())
        .required().messages({ 'any.required': 'Los datos del dueño son requeridos' }),
    plan: planSelectionSchema.required().messages({ 'any.required': 'El plan es requerido' }),
    card: paymentCardSchema.required().messages({ 'any.required': 'Los datos de la tarjeta son requeridos' }),
    lead_uuid: leadUuidSchema.allow(null).default(null),
});

const optionalText = (max: number) => Joi.string().trim().max(max).allow('', null).empty('').default(null);
const optionalId = Joi.number().integer().positive().allow(null).default(null);

// Snapshot del wizard para seguimiento de abandono; todo opcional salvo el lead_uuid.
export const checkoutLeadSchema = Joi.object({
    lead_uuid: leadUuidSchema.required().messages({ 'any.required': 'El seguimiento del checkout es requerido' }),
    last_step_reached: Joi.number().integer().min(1).max(4).allow(null).default(null),
    company_name: optionalText(200),
    company_document: optionalText(20),
    company_address: optionalText(255),
    company_phone: optionalText(20),
    country_id: optionalId,
    ubigeo_id: optionalId,
    first_name: optionalText(100),
    last_name: optionalText(100),
    email: optionalText(100),
    owner_phone: optionalText(20),
    plan_public_id: Joi.string().guid().allow(null).default(null),
    billing_period: Joi.string().valid('monthly', 'yearly').allow(null).default(null),
    utm_source: optionalText(100),
    utm_medium: optionalText(100),
    utm_campaign: optionalText(100),
    referrer: optionalText(255),
    language: optionalText(10),
    timezone: optionalText(50),
    user_agent: optionalText(255),
});
