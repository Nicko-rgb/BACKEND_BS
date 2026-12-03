import type { AuthenticatedUser } from '../types/auth';

// Roles base del sistema.
export const MANAGED_ROLES = ['system', 'super_admin', 'administrador', 'empleado', 'cliente'] as const;

export type ManagedRole = (typeof MANAGED_ROLES)[number];

// Niveles de dsg_bss_role.scope_level (ver system/database/seeders/002_role.ts); cliente es null.
export const SCOPE_LEVEL = { SYSTEM: 1, SUPER_ADMIN: 2, ADMINISTRADOR: 3, EMPLEADO: 4 } as const;

// Permiso que exige crear/editar un usuario de cada rol.
const ROLE_MANAGE_PERMISSIONS: Record<ManagedRole, string> = {
    system: 'system.full_access',
    super_admin: 'user.manage_all',
    administrador: 'user.administrator_manage',
    empleado: 'user.employee_manage',
    cliente: 'user.client_manage',
};

export const isManagedRole = (value: string): value is ManagedRole =>
    (MANAGED_ROLES as readonly string[]).includes(value);

// Se gestiona un rol de igual o menor privilegio (scope_level mayor o igual); cliente, cualquier rol del panel.
export const canManageScope = (actorScope: number | null, targetScope: number | null): boolean =>
    actorScope !== null && (targetScope === null || actorScope <= targetScope);

/**
 * ¿`user` puede gestionar el rol `role`? Exige la jerarquía por scope_level y el
 * permiso de ese rol — system.full_access cubre el permiso, no la jerarquía.
 */
export const canAssignRole = (
    user: Pick<AuthenticatedUser, 'scope_level' | 'permissions'>,
    role: { key: string; scope_level: number | null },
): boolean => {
    if (!isManagedRole(role.key) || !canManageScope(user.scope_level, role.scope_level)) return false;
    return user.permissions.includes('system.full_access') || user.permissions.includes(ROLE_MANAGE_PERMISSIONS[role.key]);
};
