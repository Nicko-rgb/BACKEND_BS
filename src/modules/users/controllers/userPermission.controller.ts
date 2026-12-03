import type { Request, Response } from 'express';
import * as UserPermissionService from '../service/userPermission.service';
import { toUserPermissionsDto } from '../dto/userPermission.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const getUserPermissions = async (req: Request, res: Response) => {
    const keys = await UserPermissionService.getKeys(String(req.params.userPublicId));
    return ApiResponse.ok(res, toUserPermissionsDto(keys), 'Permisos del usuario obtenidos exitosamente');
};
