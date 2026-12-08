import Joi from 'joi';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const reportFilters = {
    from: Joi.string().pattern(DATE_PATTERN).required().messages({
        'string.pattern.base': 'La fecha inicial debe tener el formato AAAA-MM-DD',
        'any.required': 'La fecha inicial es requerida',
    }),
    to: Joi.string().pattern(DATE_PATTERN).required().messages({
        'string.pattern.base': 'La fecha final debe tener el formato AAAA-MM-DD',
        'any.required': 'La fecha final es requerida',
    }),
    planPublicId: Joi.string().guid().messages({ 'string.guid': 'El plan seleccionado no es válido' }),
    billingPeriod: Joi.string().valid('monthly', 'yearly').messages({ 'any.only': 'La periodicidad debe ser monthly o yearly' }),
    countryId: Joi.number().integer().min(1).messages({ 'number.base': 'El país seleccionado no es válido' }),
};

const groupBy = Joi.string().valid('day', 'month').default('month').messages({ 'any.only': 'La agrupación debe ser day o month' });

export const reportDashboardQuerySchema = Joi.object({ ...reportFilters, groupBy });

export const reportInvoicesQuerySchema = Joi.object({
    ...reportFilters,
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
});
