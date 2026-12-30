import Joi from 'joi';

// Apertura: dentro del día (00:00–23:59). El cierre además admite '24:00'
// (fin del día); '00:00' también vale como fin del día y el service lo
// normaliza a '24:00' antes de comparar y guardar (mismo criterio que
// BusinessHour.end_time). La comparación cierre > apertura vive en el service
// (sucursalConfig.service.ts::saveBySucursalPublicId).
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const END_TIME_PATTERN = /^(([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?|24:00(:00)?)$/;

const timeField = (pattern: RegExp, formatMessage: string) =>
    Joi.string().trim().pattern(pattern).allow('', null).messages({
        'string.pattern.base': formatMessage,
    });

const socialField = (label: string) =>
    Joi.string().trim().uri({ scheme: ['http', 'https'] }).max(500).allow('', null).messages({
        'string.uri': `${label} debe ser una URL válida (https://...)`,
        'string.uriCustomScheme': `${label} debe empezar con http:// o https://`,
        'string.max': `${label} no puede superar 500 caracteres`,
    });

export const saveSucursalConfigSchema = Joi.object({
    social_facebook: socialField('Facebook'),
    social_instagram: socialField('Instagram'),
    social_tiktok: socialField('TikTok'),
    social_youtube: socialField('YouTube'),
    social_whatsapp: Joi.string().trim().pattern(/^\d{7,15}$/).allow('', null).messages({
        'string.pattern.base': 'Solo dígitos, entre 7 y 15 (ej: 51987654321)',
    }),
    whatsapp_message: Joi.string().trim().max(300).allow('', null).messages({
        'string.max': 'El mensaje no puede superar 300 caracteres',
    }),
    opening_time: timeField(TIME_PATTERN, 'El horario de apertura no es válido (HH:mm)'),
    closing_time: timeField(END_TIME_PATTERN, 'El horario de cierre no es válido (HH:mm; 24:00 o 00:00 = fin del día)'),
    min_price: Joi.number().min(0).allow(null).messages({
        'number.base': 'El precio mínimo debe ser un número',
        'number.min': 'El precio mínimo debe ser mayor o igual a 0',
    }),
    min_deposit_percent: Joi.number().integer().min(1).max(99).allow(null).messages({
        'number.base': 'El adelanto mínimo debe ser un número',
        'number.integer': 'El adelanto mínimo debe ser un porcentaje entero',
        'number.min': 'El adelanto mínimo debe ser al menos 1 %',
        'number.max': 'El adelanto mínimo debe ser menor a 100 %; para cobrar todo, desactiva los adelantos',
    }),
    features: Joi.string().trim().max(2000).allow('', null).messages({
        'string.max': 'Las características no pueden superar 2000 caracteres',
    }),
}).min(1).messages({
    'object.min': 'Debe enviar al menos un campo para guardar',
});
