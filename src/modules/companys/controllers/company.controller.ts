import type { Request, Response } from 'express';
import * as CompanyService from '../service/company.service';
import * as CompanyContextService from '../service/companyContext.service';
import * as CompanyDeletionService from '../service/companyDeletion.service';
import { toCompanyListDto, toCompanyDetailDto, toCompanyDeletionPreviewDto } from '../dto/company.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';

// Lista las empresas principales, paginado, con su dueño y su plan — el alcance según el rol del caller se resuelve en company.service.ts
export const list = async (req: Request, res: Response) => {
    const data = req.validatedQuery;
    const user = req.user;
    const { rows, count, plans } = await CompanyService.list(data, user!);
    const companys = rows.map((row) => toCompanyListDto(row, plans[row.company_id] ?? null) );
    const pagination = toPaginationMeta(count, req.validatedQuery);

    return ApiResponse.ok( res, companys, 'Empresas obtenidas', 200, { pagination } );
};

// Detalle de una empresa — busca por public_id, nunca por company_id/tenant_id (ver company.service.ts → getByPublicId).
export const getByPublicId = async (req: Request, res: Response) => {
    const publicId = String(req.params.publicId)
    const user = req.user;
    const company = await CompanyService.getByPublicId(publicId, user!);
    return ApiResponse.ok(res, toCompanyDetailDto(company), 'Empresa obtenida');
};

// Autoedición de la propia empresa — sin `document` (RUC), ver company.service.ts → updateByPublicId.
export const updateByPublicId = async (req: Request, res: Response) => {
    const publicId = String(req.params.publicId)
    const data = req.validatedData;
    const user = req.user;
    const company = await CompanyService.updateByPublicId(publicId, data, user!);
    return ApiResponse.ok(res, toCompanyDetailDto(company), 'Empresa actualizada exitosamente');
};

// Alta de primaria (system, suscripción nueva) o hermana (suscripción heredada del árbol).
const REGISTER_MESSAGES = {
    SENT: 'Empresa registrada. Se envió el link de pago al correo del dueño.',
    FAILED: 'Empresa registrada y pendiente de pago, pero no se pudo enviar el link de pago.',
    NONE: 'Empresa registrada exitosamente',
};

export const registerCompany = async (req: Request, res: Response) => {
    const data = req.validatedData;
    const user = req.user;
    const { company, plan, paymentLink } = await CompanyService.register(data, user!);
    return ApiResponse.created(res, toCompanyListDto(company, plan), REGISTER_MESSAGES[paymentLink ?? 'NONE']);
};

// Árbol empresa → sucursales → espacios del tenant, con `access` por nodo.
export const getTenantTree = async (req: Request, res: Response) => {
    const tenantId = String(req.params.tenantId);
    const tree = await CompanyContextService.getTenantTree(req.user!, tenantId);
    return ApiResponse.ok(res, tree, 'Árbol del tenant obtenido');
};

// Lo que se elimina junto con la empresa, para confirmar antes de eliminarla.
export const getDeletionPreview = async (req: Request, res: Response) => {
    const scope = await CompanyDeletionService.getDeletionPreview(String(req.params.publicId), req.user!);
    return ApiResponse.ok(res, toCompanyDeletionPreviewDto(scope), 'Alcance de la eliminación obtenido');
};

export const deleteCompany = async (req: Request, res: Response) => {
    const { isTenant } = await CompanyDeletionService.deleteCompany(String(req.params.publicId), req.validatedData, req.user!);
    const message = isTenant ? 'Empresa eliminada junto con todo su grupo. La suscripción fue cancelada.' : 'Empresa eliminada exitosamente';
    return ApiResponse.ok(res, { isTenant }, message);
};
