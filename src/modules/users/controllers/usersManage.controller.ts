import type { Request, Response } from 'express';
import * as UsersManageService from '../service/usersManage.service';
import { toUserListDto, toUserTreeDto } from '../dto/usersManage.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';

export const listAllUsers = async (req: Request, res: Response) => {
    const validatedQuery = req.validatedQuery;
    const { rows, count } = await UsersManageService.listAllUsers(validatedQuery);
    const pagination = toPaginationMeta(count, validatedQuery);
    const list = rows.map(toUserListDto);
    return ApiResponse.ok(res, list, 'Usuarios obtenidos exitosamente', 200, { pagination });
};

export const createSystemUser = async (req: Request, res: Response) => {
    const validatedData = req.validatedData;
    const user = req.user!;
    const createdUser = await UsersManageService.createSystemUser(validatedData, user);
    return ApiResponse.created(res, toUserListDto(createdUser), 'Nuevo usuario de sistema creado');
};

export const getUserTree = async (req: Request, res: Response) => {
    const userPublicId = String(req.params.userPublicId);
    const tree = await UsersManageService.getUserTree(userPublicId);
    return ApiResponse.ok(res, toUserTreeDto(tree), 'Usuario obtenido exitosamente');
};

export const updateUser = async (req: Request, res: Response) => {
    const user = await UsersManageService.updateUser(String(req.params.userPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toUserListDto(user), 'Usuario actualizado exitosamente');
};
