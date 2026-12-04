import type { Permission } from '../../system/database/models';

export const toUserPermissionsDto = (keys: string[]) => ({ keys });

export const toAssignablePermissionDto = (permission: Permission) => ({
    key: permission.key,
    label: permission.label,
    description: permission.description,
    module: permission.module,
    groupName: permission.group_name,
});
