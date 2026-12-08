import type { Request, Response } from 'express';
import * as SubscriptionReportService from '../service/subscriptionReport.service';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';
import { toReportChargeDto } from '../dto/subscriptionReport.dto';

export const getReportDashboard = async (req: Request, res: Response) => {
    const dashboard = await SubscriptionReportService.getDashboard(req.validatedQuery, req.user!);
    return ApiResponse.ok(res, dashboard, 'Reporte de suscripciones obtenido exitosamente');
};

export const listReportCharges = async (req: Request, res: Response) => {
    const { rows, count } = await SubscriptionReportService.listCharges(req.validatedQuery, req.user!);
    const pagination = toPaginationMeta(count, req.validatedQuery);
    return ApiResponse.ok(res, rows.map(toReportChargeDto), 'Cobros obtenidos exitosamente', 200, { pagination });
};

export const exportReport = async (req: Request, res: Response) => {
    const { buffer, fileName } = await SubscriptionReportService.exportReport(req.validatedQuery, req.user!);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(buffer);
};
