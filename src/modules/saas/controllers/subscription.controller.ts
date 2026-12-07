import type { Request, Response } from 'express';
import * as SubscriptionService from '../service/subscription.service';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';
import { toInvoiceDto } from '../dto/invoice.dto';
import { toSubscriptionPeriodDto } from '../dto/subscription.dto';

export const listInvoices = async (req: Request, res: Response) => {
    const tenantId = String(req.params.tenantId);
    const user = req.user!;
    const { rows, count } = await SubscriptionService.listInvoices(tenantId, req.validatedQuery, user);
    const pagination = toPaginationMeta(count, req.validatedQuery);
    return ApiResponse.ok(res, rows.map(toInvoiceDto), 'Facturas obtenidas exitosamente', 200, { pagination });
};

export const syncGateway = async (req: Request, res: Response) => {
    const companyPublicId = String(req.params.companyPublicId);
    const user = req.user!;
    await SubscriptionService.syncWithGateway(companyPublicId, user);
    return ApiResponse.ok(res, null, 'Suscripción sincronizada con MercadoPago');
};

export const cancelSubscription = async (req: Request, res: Response) => {
    const tenantId = String(req.params.tenantId);
    const user = req.user!;
    const result = await SubscriptionService.cancelSubscription(tenantId, user);
    return ApiResponse.ok(res, toSubscriptionPeriodDto(result), 'Cancelaste tu suscripción. Seguirá vigente hasta el fin del período pagado.');
};

export const reactivateSubscription = async (req: Request, res: Response) => {
    const tenantId = String(req.params.tenantId);
    const user = req.user!;
    const result = await SubscriptionService.reactivateSubscription(tenantId, user);
    return ApiResponse.ok(res, toSubscriptionPeriodDto(result), 'Reactivaste tu suscripción. El cobro automático continuará al terminar el período actual.');
};

export const resendPaymentLink = async (req: Request, res: Response) => {
    await SubscriptionService.resendPaymentLink(String(req.params.tenantId), req.user!);
    return ApiResponse.ok(res, null, 'Te enviamos el link de pago a tu correo.');
};

export const purchasePlan = async (req: Request, res: Response) => {
    await SubscriptionService.purchasePlan(String(req.params.tenantId), req.validatedData, req.user!);
    return ApiResponse.ok(res, null, 'Te enviamos el link de pago a tu correo. Tu suscripción se activará cuando se confirme el pago.');
};

export const updatePaymentCard = async (req: Request, res: Response) => {
    await SubscriptionService.updatePaymentCard(String(req.params.tenantId), req.validatedData, req.user!);
    return ApiResponse.ok(res, null, 'Actualizaste tu tarjeta. El próximo cobro de tu suscripción se hará con ella.');
};
