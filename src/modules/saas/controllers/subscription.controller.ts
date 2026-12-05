import type { Request, Response } from 'express';
import * as SubscriptionService from '../service/subscription.service';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';
import { toInvoiceDto } from '../dto/invoice.dto';
import { toCancelSubscriptionDto } from '../dto/subscription.dto';

export const listInvoices = async (req: Request, res: Response) => {
    const { rows, count } = await SubscriptionService.listInvoices(String(req.params.tenantId), req.validatedQuery, req.user!);
    const pagination = toPaginationMeta(count, req.validatedQuery);
    return ApiResponse.ok(res, rows.map(toInvoiceDto), 'Facturas obtenidas exitosamente', 200, { pagination });
};

export const syncGateway = async (req: Request, res: Response) => {
    await SubscriptionService.syncWithGateway(String(req.params.companyPublicId), req.user!);
    return ApiResponse.ok(res, null, 'Suscripción sincronizada con MercadoPago');
};

export const cancelSubscription = async (req: Request, res: Response) => {
    const result = await SubscriptionService.cancelSubscription(String(req.params.tenantId), req.user!);
    return ApiResponse.ok(res, toCancelSubscriptionDto(result), 'Cancelaste tu plan. Podrás seguir usándolo hasta el fin del período pagado.');
};
