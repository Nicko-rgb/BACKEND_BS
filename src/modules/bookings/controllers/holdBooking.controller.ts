import type { Request, Response } from 'express';
import * as HoldBookingService from '../service/holdBooking.service';
import { toCreateHoldsDto, toHoldWindowDto, toReleasedHoldsDto } from '../dto/holdBooking.dto';
import { toHoldSlot } from '../utils/bookingSocket';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const createHolds = async (req: Request, res: Response) => {
    const result = await HoldBookingService.createHolds(req.validatedData, req.user!);
    const message = result.rejected.length > 0 ? 'Algunos horarios ya no están disponibles' : 'Horarios reservados';
    return ApiResponse.created(res, toCreateHoldsDto(result), message);
};

export const releaseHolds = async (req: Request, res: Response) => {
    const released = await HoldBookingService.releaseHolds(req.validatedData, req.user!);
    return ApiResponse.ok(res, toReleasedHoldsDto(released), 'Horarios liberados');
};

export const resizeHold = async (req: Request, res: Response) => {
    const hold = await HoldBookingService.resizeHold(req.validatedData, req.user!);
    return ApiResponse.ok(res, toHoldSlot(hold), 'Horario actualizado');
};

export const extendHolds = async (req: Request, res: Response) => {
    const window = await HoldBookingService.extendHolds(req.validatedData, req.user!);
    return ApiResponse.ok(res, toHoldWindowDto(window), 'Tiempo extendido 2 minutos');
};
