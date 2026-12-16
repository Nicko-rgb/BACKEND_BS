import type { Request, Response } from 'express';
import * as PaymentConfigService from '../service/paymentConfig.service';
import * as MercadoPagoConnectionService from '../service/mercadoPagoConnection.service';
import { toMercadoPagoStatusDto, toManualPaymentAccountDto } from '../dto/paymentConfig.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

// URL de Mercado Pago para autorizar la conexión de una sucursal.
export const getMercadoPagoAuthorizationUrl = async (req: Request, res: Response) => {
    const authorizationUrl = await MercadoPagoConnectionService.getAuthorizationUrl(String(req.params.sucursalPublicId), req.user!);
    return ApiResponse.ok(res, { authorizationUrl }, 'Continúa en Mercado Pago');
};

// Conecta la cuenta autorizada a la sucursal que inició la solicitud.
export const connectMercadoPago = async (req: Request, res: Response) => {
    const sucursal = await MercadoPagoConnectionService.connect(req.validatedData, req.user!);
    return ApiResponse.ok(res, { tenantId: sucursal.tenant_id, sucursalPublicId: sucursal.public_id }, 'Mercado Pago conectado');
};

export const getMercadoPagoStatus = async (req: Request, res: Response) => {
    const { credential, connected } = await MercadoPagoConnectionService.getStatus(String(req.params.sucursalPublicId), req.user!);
    return ApiResponse.ok(res, toMercadoPagoStatusDto(credential, connected), 'Estado de Mercado Pago obtenido');
};

export const disconnectMercadoPago = async (req: Request, res: Response) => {
    await MercadoPagoConnectionService.disconnect(String(req.params.sucursalPublicId), req.user!);
    return ApiResponse.ok(res, null, 'Mercado Pago desconectado');
};

export const listManualAccounts = async (req: Request, res: Response) => {
    const accounts = await PaymentConfigService.listManualAccounts(String(req.params.sucursalPublicId), req.user!);
    return ApiResponse.ok(res, accounts.map(toManualPaymentAccountDto), 'Cuentas obtenidas');
};
export const getManualAccount = async (req: Request, res: Response) => {
    const account = await PaymentConfigService.getManualAccount(String(req.params.sucursalPublicId), Number(req.params.paymentTypeId), req.user!);
    return ApiResponse.ok(res, account ? toManualPaymentAccountDto(account) : null, 'Cuenta obtenida');
};
export const saveManualAccount = async (req: Request, res: Response) => {
    const account = await PaymentConfigService.saveManualAccount(String(req.params.sucursalPublicId), Number(req.params.paymentTypeId), req.validatedData, req.user!, req.file);
    return ApiResponse.ok(res, toManualPaymentAccountDto(account), 'Cuenta guardada');
};
export const deleteManualAccount = async (req: Request, res: Response) => {
    await PaymentConfigService.deleteManualAccount(String(req.params.sucursalPublicId), Number(req.params.paymentTypeId), req.user!);
    return ApiResponse.ok(res, null, 'Cuenta eliminada');
};
