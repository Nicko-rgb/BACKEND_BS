import type { Request, Response } from 'express';
import * as UserService from '../service/user.service';
import { toUserDetailDto } from '../dto/user.dto';
import { toCompanyAssignmentsDto } from '../dto/companyUsers.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const listByCompany = async (req: Request, res: Response) => {
    const publicId = String(req.params.companyPublicId);
    const { company, users, assignments } = await UserService.listByCompany(publicId, req.user!);
    return ApiResponse.ok(res, toCompanyAssignmentsDto(company, users, assignments), 'Usuarios obtenidos');
};

export const getOwnProfile = async (req: Request, res: Response) => {
    const user = await UserService.getById(req.user!.user_id);
    return ApiResponse.ok(res, toUserDetailDto(user), 'Perfil obtenido exitosamente');
};
