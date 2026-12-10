import type { Request, Response } from 'express';
import * as SucursalBookingService from '../service/sucursalBooking.service';
import { toSucursalBookingDetailDto, toSucursalBookingDto } from '../dto/sucursalBooking.dto';
import { toPaginationMeta } from '../../../shared/utils/paginate';
import ApiResponse from '../../../shared/utils/ApiResponse';
import type { SucursalBookingListQuery } from '../interfaces/sucursalBooking.interface';

// Listado del portal de reservas: sucursales publicadas, paginadas.
export const listBookings = async (req: Request, res: Response) => {
    const query = req.validatedQuery as SucursalBookingListQuery;
    const { rows, count } = await SucursalBookingService.listPublished(query);
    const pagination = toPaginationMeta(count, query);
    return ApiResponse.ok(res, rows.map(toSucursalBookingDto), 'Sucursales obtenidas', 200, { pagination });
};

export const getBookingDetail = async (req: Request, res: Response) => {
    const detail = await SucursalBookingService.getPublishedDetail(String(req.params.publicId));
    return ApiResponse.ok(res, toSucursalBookingDetailDto(detail), 'Sucursal obtenida');
};
