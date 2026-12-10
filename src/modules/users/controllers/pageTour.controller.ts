import type { Request, Response } from 'express';
import * as PageTourService from '../service/pageTour.service';
import { toPageTourDto } from '../dto/user.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const getPageTour = async (req: Request, res: Response) => {
    const { pageKey } = req.validatedQuery;
    const completed = await PageTourService.isCompleted(req.user!.user_id, pageKey);
    return ApiResponse.ok(res, toPageTourDto(pageKey, completed), 'Estado del tour obtenido exitosamente');
};

export const completePageTour = async (req: Request, res: Response) => {
    const { pageKey } = req.validatedData;
    await PageTourService.complete(req.user!.user_id, pageKey);
    return ApiResponse.ok(res, toPageTourDto(pageKey, true), 'Tour completado');
};
