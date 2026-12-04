import type { Request, Response } from 'express';
import * as SaaSWebhookService from '../service/saasWebhook.service';
import ApiResponse from '../../../shared/utils/ApiResponse';

// Aviso de MercadoPago (suscripción o cobro recurrente) — público, la autenticidad se valida por firma en el service.
export const handleMercadoPagoWebhook = async (req: Request, res: Response) => {
    await SaaSWebhookService.handleWebhook({
        dataId: req.query['data.id'] as string | undefined,
        type: (req.query.type as string | undefined) ?? req.body?.type,
        xSignature: req.headers['x-signature'] as string | undefined,
        xRequestId: req.headers['x-request-id'] as string | undefined,
    });

    return ApiResponse.ok(res, null, 'OK');
};
