import type { Request, Response } from 'express';
import * as UsersManageService from '../service/usersManage.service';
import { toAssignableEntityDto, toCreatableRoleDto, toUserDetailDto, toUserListDto } from '../dto/usersManage.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';
import { toPaginationMeta } from '../../../shared/utils/paginate';

export const listUsers = async (req: Request, res: Response) => {
    const { rows, count } = await UsersManageService.listUsers(req.validatedQuery, req.user!);
    const pagination = toPaginationMeta(count, req.validatedQuery);
    return ApiResponse.ok(res, rows.map(toUserListDto), 'Usuarios obtenidos exitosamente', 200, { pagination });
};

export const listCreatableRoles = async (req: Request, res: Response) => {
    const roles = await UsersManageService.listCreatableRoles(req.user!);
    return ApiResponse.ok(res, roles.map(toCreatableRoleDto), 'Roles obtenidos exitosamente');
};

export const listAssignableEntities = async (req: Request, res: Response) => {
    const entities = await UsersManageService.listAssignableEntities(req.user!, req.validatedQuery.tenantId);
    return ApiResponse.ok(res, entities.map(toAssignableEntityDto), 'Empresas y sucursales obtenidas exitosamente');
};

export const getUserDetail = async (req: Request, res: Response) => {
    const detail = await UsersManageService.getDetail(String(req.params.userPublicId), req.user!);
    return ApiResponse.ok(res, toUserDetailDto(detail), 'Usuario obtenido exitosamente');
};

export const createUser = async (req: Request, res: Response) => {
    const row = await UsersManageService.createUser(req.validatedData, req.user!);
    return ApiResponse.created(res, toUserListDto(row), 'Usuario creado exitosamente');
};

export const updateUser = async (req: Request, res: Response) => {
    const row = await UsersManageService.updateUser(String(req.params.userPublicId), req.validatedData, req.user!);
    return ApiResponse.ok(res, toUserListDto(row), 'Usuario actualizado exitosamente');
};

export const deleteUser = async (req: Request, res: Response) => {
    await UsersManageService.deleteUser(String(req.params.userPublicId), req.user!);
    return ApiResponse.ok(res, null, 'Usuario eliminado exitosamente');
};

export const updateUserStatus = async (req: Request, res: Response) => {
    const { is_enabled } = req.validatedData;
    const row = await UsersManageService.setStatus(String(req.params.userPublicId), is_enabled, req.user!);
    return ApiResponse.ok(res, toUserListDto(row), is_enabled ? 'Usuario habilitado exitosamente' : 'Usuario inhabilitado exitosamente');
};
