import type { Request, Response } from 'express';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';
import * as BookingAdminService from '../service/bookingAdmin.service';
import { toBookingDto } from '../dto/booking.dto';
import { toHoldSlot } from '../utils/bookingSocket';

export const create = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.create(String(req.params.spacePublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Reserva manual registrada exitosamente');
};

export const registerPayment = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.registerPayment(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Pago registrado exitosamente');
};

export const confirm = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.confirm(String(req.params.bookingPublicId), req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), 'Reserva confirmada exitosamente');
};

export const cancel = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.cancel(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), 'Reserva cancelada exitosamente');
};

export const listBySpace = async (req: Request, res: Response) => {
    const { rows, count } = await BookingAdminService.listBySpace(String(req.params.spacePublicId), req.validatedQuery, req.user!);
    return ApiResponse.ok(res, rows.map(toBookingDto), 'Reservas obtenidas exitosamente', 200, {
        pagination: toPaginationMeta(count, req.validatedQuery),
    });
};

export const listHolds = async (req: Request, res: Response) => {
    const holds = await BookingAdminService.listHolds(String(req.params.spacePublicId), req.validatedQuery);
    return ApiResponse.ok(res, holds.map(toHoldSlot), 'Holds obtenidos exitosamente');
};
