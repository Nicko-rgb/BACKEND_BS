import type { Request, Response } from 'express';
import * as RecursosBookingService from '../service/recursosBooking.service';
import { toPaymentMethodDto, toSpaceOccupancyDto, toSpaceScheduleDto, toSucursalBookingDetailDto, toSucursalBookingDto } from '../dto/recursosBooking.dto';
import { toPaginationMeta } from '../../../shared/utils/paginate';
import { toTicketDto } from '../dto/booking.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';
import type { SucursalBookingListQuery } from '../../companys/interfaces/sucursalBooking.interface';
import type { OccupancyQuery } from '../interfaces/recursosBooking.interface';

export const listSucursals = async (req: Request, res: Response) => {
    const query = req.validatedQuery as SucursalBookingListQuery;
    const { rows, count } = await RecursosBookingService.listPublished(query);
    const pagination = toPaginationMeta(count, query);
    return ApiResponse.ok(res, rows.map(toSucursalBookingDto), 'Sucursales obtenidas', 200, { pagination });
};

export const getSucursal = async (req: Request, res: Response) => {
    const detail = await RecursosBookingService.getPublishedDetail(String(req.params.publicId));
    return ApiResponse.ok(res, toSucursalBookingDetailDto(detail), 'Sucursal obtenida');
};

export const getSpaceSchedule = async (req: Request, res: Response) => {
    const schedule = await RecursosBookingService.getSpaceSchedule(String(req.params.spacePublicId));
    return ApiResponse.ok(res, toSpaceScheduleDto(schedule), 'Horario obtenido');
};

export const getSpaceOccupancy = async (req: Request, res: Response) => {
    const occupancy = await RecursosBookingService.getSpaceOccupancy(String(req.params.spacePublicId), req.validatedQuery as OccupancyQuery, req.user?.user_id ?? null);
    return ApiResponse.ok(res, toSpaceOccupancyDto(occupancy), 'Ocupación obtenida');
};

export const getPaymentMethods = async (req: Request, res: Response) => {
    const methods = await RecursosBookingService.getPaymentMethods(String(req.params.publicId), Boolean(req.user));
    return ApiResponse.ok(res, methods.map(toPaymentMethodDto), 'Métodos de pago obtenidos');
};

export const getTicket = async (req: Request, res: Response) => {
    const payment = await RecursosBookingService.getTicket(String(req.params.receiptNumber), req.user!);
    return ApiResponse.ok(res, toTicketDto(payment), 'Ticket obtenido exitosamente');
};
