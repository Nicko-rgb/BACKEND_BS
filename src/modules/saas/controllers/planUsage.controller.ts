import type { Request, Response } from 'express';
import * as PlanUsageService from '../service/planUsage.service';
import { toPlanUsageDto, toPlanUsageOverviewDto } from '../dto/planUsage.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const getPlanUsage = async (req: Request, res: Response) => {
    const result = await PlanUsageService.getTenantPlanUsage(String(req.params.tenantId), req.user!);
    return ApiResponse.ok(res, toPlanUsageDto(result), 'Uso del plan obtenido exitosamente');
};

export const getPlanUsageOverview = async (req: Request, res: Response) => {
    const result = await PlanUsageService.getTenantPlanOverview(String(req.params.tenantId), req.user!);
    return ApiResponse.ok(res, toPlanUsageOverviewDto(result), 'Resumen de uso del plan obtenido exitosamente');
};
