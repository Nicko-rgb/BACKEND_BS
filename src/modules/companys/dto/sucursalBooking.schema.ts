import Joi from 'joi';
import { paginationQuerySchema } from '../../../shared/dto/pagination.schema';

export const sucursalBookingListSchema = paginationQuerySchema.keys({
    search: Joi.string().trim().max(100).allow(''),
});
