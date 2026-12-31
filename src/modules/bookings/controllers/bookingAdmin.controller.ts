import type { Request, Response } from 'express';
import ApiResponse from '../../../shared/utils/ApiResponse';
import * as BookingAdminService from '../service/bookingAdmin.service';
import { toAdminOccupancyDto, toBookingDetailsDto, toBookingDto, toMovementDetailsDto } from '../dto/booking.dto';

export const create = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.create(String(req.params.spacePublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Reserva manual registrada exitosamente');
};

export const registerPayment = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.registerPayment(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Pago registrado exitosamente');
};

export const returnSurplus = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.returnSurplus(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.created(res, toBookingDto(booking), 'Sobrante devuelto registrado exitosamente');
};

const STATUS_MESSAGES = {
    CONFIRMED: 'Reserva confirmada exitosamente',
    COMPLETED: 'Reserva marcada como completada',
    NO_SHOW: 'Reserva marcada como no asistida',
    REJECTED: 'Reserva rechazada exitosamente',
} as const;

export const updateStatus = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.updateStatus(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), STATUS_MESSAGES[req.validatedData.status as keyof typeof STATUS_MESSAGES]);
};

export const reschedule = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.reschedule(String(req.params.bookingPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), 'Reserva reprogramada exitosamente');
};

const MOVEMENT_STATUS_MESSAGES = {
    PAID: 'Pago aprobado exitosamente',
    FAILED: 'Comprobante rechazado exitosamente',
    REFUNDED: 'Pago reembolsado exitosamente',
} as const;

export const updateMovementStatus = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.updateMovementStatus(String(req.params.movementPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), MOVEMENT_STATUS_MESSAGES[req.validatedData.status as keyof typeof MOVEMENT_STATUS_MESSAGES]);
};

export const getDetail = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.getDetail(String(req.params.bookingPublicId), req.user!);
    return ApiResponse.ok(res, toBookingDto(booking), 'Reserva obtenida exitosamente');
};

export const getMovementDetails = async (req: Request, res: Response) => {
    const movement = await BookingAdminService.getMovementDetails(String(req.params.movementPublicId), req.user!);
    return ApiResponse.ok(res, toMovementDetailsDto(movement), 'Movimiento obtenido exitosamente');
};

export const getBookingDetails = async (req: Request, res: Response) => {
    const booking = await BookingAdminService.getBookingDetails(String(req.params.bookingPublicId), req.user!);
    return ApiResponse.ok(res, toBookingDetailsDto(booking), 'Reserva obtenida exitosamente');
};


export const getSpaceOccupancy = async (req: Request, res: Response) => {
    const occupancy = await BookingAdminService.getSpaceOccupancy(String(req.params.spacePublicId), req.validatedQuery, req.user!);
    return ApiResponse.ok(res, toAdminOccupancyDto(occupancy), 'Ocupación obtenida');
};
