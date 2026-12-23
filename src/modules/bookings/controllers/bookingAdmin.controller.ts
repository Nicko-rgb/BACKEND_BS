import type { Request, Response } from 'express';
import ApiResponse from '../../../shared/utils/ApiResponse';
import * as BookingAdminService from '../service/bookingAdmin.service';
import { toAdminOccupancyDto, toBookingDto } from '../dto/booking.dto';

export const create = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.create(String(req.params.spacePublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Reserva manual registrada exitosamente');
};

export const registerPayment = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.registerPayment(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Pago registrado exitosamente');
};

export const updateStatus = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.updateStatus(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), booking.status === 'REJECTED' ? 'Reserva rechazada exitosamente' : 'Reserva confirmada exitosamente');
};

export const getDetail = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.getDetail(String(req.params.bookingPublicId), req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), 'Reserva obtenida exitosamente');
};

export const getSpaceOccupancy = async (req: Request, res: Response) => {
    const occupancy = await BookingAdminService.getSpaceOccupancy(String(req.params.spacePublicId), req.validatedQuery, req.user!);
    return ApiResponse.ok(res, toAdminOccupancyDto(occupancy), 'Ocupación obtenida');
};
