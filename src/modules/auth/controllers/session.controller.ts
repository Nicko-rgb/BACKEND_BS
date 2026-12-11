import type { Request, Response } from 'express';
import * as SessionService from '../service/session.service';
import { toLoginAdminDto, toLoginBookingDto } from '../dto/session.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const loginAdmin = async (req: Request, res: Response) => {
    const data = req.validatedData;
    const result = await SessionService.loginAdmin(data);
    return ApiResponse.ok(res, toLoginAdminDto(result), 'Sesión iniciada');
};

export const loginBooking = async (req: Request, res: Response) => {
    const data = req.validatedData;
    const result = await SessionService.loginBooking(data);
    return ApiResponse.ok(res, toLoginBookingDto(result), 'Sesión iniciada');
};

export const registerBooking = async (req: Request, res: Response) => {
    const result = await SessionService.registerBooking(req.validatedData);
    return ApiResponse.created(res, toLoginBookingDto(result), 'Cuenta creada exitosamente');
};

export const loginGoogle = async (req: Request, res: Response) => {
    const result = await SessionService.loginGoogle(req.validatedData);
    return ApiResponse.ok(res, toLoginBookingDto(result), 'Sesión iniciada');
};

export const loginFacebook = async (req: Request, res: Response) => {
    const result = await SessionService.loginFacebook(req.validatedData);
    return ApiResponse.ok(res, toLoginBookingDto(result), 'Sesión iniciada');
};

export const logout = async (req: Request, res: Response) => {
    const user = req.user!;
    await SessionService.logout(user);
    return ApiResponse.ok(res, null, 'Sesión cerrada');
};
