import type { Request, Response } from 'express';
import * as PaymentBalanceService from '../service/paymentBalance.service';
import { toPaymentDto } from '../dto/booking.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const payBalance = async (req: Request, res: Response) => {
    const { payment, message } = await PaymentBalanceService.payBalance(String(req.params.paymentPublicId), req.validatedData, req.user!, req.file);
    return ApiResponse.created(res, toPaymentDto(payment), message);
};
