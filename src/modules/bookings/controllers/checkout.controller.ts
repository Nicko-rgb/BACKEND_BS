import type { Request, Response } from 'express';
import * as CheckoutService from '../service/checkout.service';
import { toPaymentDto } from '../dto/booking.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const checkout = async (req: Request, res: Response) => {
    const { payment, message } = await CheckoutService.checkout(req.validatedData, req.user!, req.file);
    return ApiResponse.created(res, toPaymentDto(payment), message);
};
