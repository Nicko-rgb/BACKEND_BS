import * as UserRepository from '../repository/user.repository';
import * as UserPermissionRepository from '../repository/userPermission.repository';
import { NotFoundError } from '../../../shared/errors/CustomErrors';

export const getKeys = async (userPublicId: string) => {
    const user = await UserRepository.findIdByPublicId(userPublicId);
    if (!user) throw new NotFoundError('Usuario no encontrado');

    return UserPermissionRepository.findKeysByUserId(Number(user.user_id));
};
