import type { Request, Response } from 'express';
import * as UserPermissionService from '../service/userPermission.service';
import { toAssignablePermissionDto, toUserPermissionsDto } from '../dto/userPermission.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const listAssignablePermissions = async (req: Request, res: Response) => {
    const permissions = await UserPermissionService.listAssignable(req.user!);
    return ApiResponse.ok(res, permissions.map(toAssignablePermissionDto), 'Permisos asignables obtenidos exitosamente');
};

export const getUserPermissions = async (req: Request, res: Response) => {
    const keys = await UserPermissionService.getKeys(String(req.params.userPublicId), req.user!);
    return ApiResponse.ok(res, toUserPermissionsDto(keys), 'Permisos del usuario obtenidos exitosamente');
};

export const replaceUserPermissions = async (req: Request, res: Response) => {
    const keys = await UserPermissionService.replaceKeys(String(req.params.userPublicId), req.validatedData.keys, req.user!);
    return ApiResponse.ok(res, toUserPermissionsDto(keys), 'Permisos del usuario actualizados exitosamente');
};
