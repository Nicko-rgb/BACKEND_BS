import type { Request, Response } from 'express';
import * as UserService from '../service/user.service';
import { toUserDetailDto } from '../dto/user.dto';
import ApiResponse from '../../../shared/utils/ApiResponse';

export const getOwnProfile = async (req: Request, res: Response) => {
    const user = await UserService.getById(req.user!.user_id);
    return ApiResponse.ok(res, toUserDetailDto(user), 'Perfil obtenido exitosamente');
};
