import * as UserPermissionRepository from '../repository/userPermission.repository';
import * as PermissionRepository from '../../system/repository/permission.repository';
import { findManageableUser } from './userAccess.service';
import { ASSIGNABLE_PERMISSION_KEYS, SYSTEM_FULL_ACCESS, isAssignablePermission } from '../constants/assignablePermissions';
import { SCOPE_LEVEL } from '../../../shared/utils/roleHierarchy';
import { invalidateUserAuthCache } from '../../../shared/utils/authorizationCache';
import cacheUtility from '../../../shared/utils/cacheUtility';
import { ForbiddenError, ValidationError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';

// Catálogo del picker: system ve todo; el resto solo lo repartible.
export const listAssignable = async (actor: AuthenticatedUser) => {
    const isSystem = actor.permissions.includes(SYSTEM_FULL_ACCESS);
    return cacheUtility.withCache('system:permissions:assignable', { isSystem }, () =>
        PermissionRepository.findAllOrdered(isSystem ? undefined : [...ASSIGNABLE_PERMISSION_KEYS])
    );
};

export const getKeys = async (publicId: string, actor: AuthenticatedUser) => {
    const user = await findManageableUser(publicId, actor);
    return UserPermissionRepository.findKeysByUserId(Number(user.user_id));
};

/**
 * Reemplaza el set del usuario dentro de lo editable por el actor: system todo el catálogo, el resto
 * solo ASSIGNABLE_PERMISSION_KEYS. Los permisos fuera de lo editable se conservan.
 */
export const replaceKeys = async (publicId: string, keys: string[], actor: AuthenticatedUser) => {
    const user = await findManageableUser(publicId, actor);
    const userId = Number(user.user_id);
    const isSystem = actor.permissions.includes(SYSTEM_FULL_ACCESS);
    const isEditable = (key: string) => isSystem || isAssignablePermission(key);

    const denied = keys.filter((key) => !isEditable(key));
    if (denied.length > 0) throw new ForbiddenError(`No puedes asignar estos permisos: ${denied.join(', ')}`);

    const found = await PermissionRepository.findByKeys(keys);
    const missing = keys.filter((key) => !found.some((permission) => permission.key === key));
    if (missing.length > 0) throw new ValidationError(`Permisos inexistentes: ${missing.join(', ')}`);
    if (user.roleRef?.scope_level !== SCOPE_LEVEL.SYSTEM && found.some((permission) => permission.module === 'system')) {
        throw new ValidationError('Los permisos del módulo system son exclusivos de usuarios system');
    }

    const current = await UserPermissionRepository.findKeysByUserId(userId);
    const grant = keys.filter((key) => !current.includes(key));
    const revoke = current.filter((key) => isEditable(key) && !keys.includes(key));

    await UserPermissionRepository.applyChanges(userId, grant, revoke, actor.user_id);
    await invalidateUserAuthCache(userId);

    return UserPermissionRepository.findKeysByUserId(userId);
};
