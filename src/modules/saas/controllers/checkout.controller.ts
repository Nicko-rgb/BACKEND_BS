import type { Request, Response } from 'express';
import * as CheckoutService from '../service/checkout.service';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toCheckoutDto } from '../dto/checkout.dto';

export const checkout = async (req: Request, res: Response) => {
    const result = await CheckoutService.checkout(req.validatedData);
    return ApiResponse.created(res, toCheckoutDto(result), 'Tu empresa fue registrada. Estamos confirmando tu pago con MercadoPago.');
};

export const trackLead = async (req: Request, res: Response) => {
    await CheckoutService.trackLead(req.validatedData);
    return ApiResponse.ok(res, null, 'Seguimiento registrado');
};
