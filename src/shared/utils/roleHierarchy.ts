import type { AuthenticatedUser } from '../types/auth';

// Roles base gestionables desde la app — clave del `:role` de /users/manage.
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

// Roles con asignación a empresa/sucursal: super_admin, administrador y empleado.
export const isAssignableScope = (scope: number | null): boolean =>
    scope !== null && scope >= SCOPE_LEVEL.SUPER_ADMIN && scope <= SCOPE_LEVEL.EMPLEADO;

// Roles de sucursal — los únicos que cambian de rol entre sí.
export const isBranchScope = (scope: number | null): boolean =>
    scope === SCOPE_LEVEL.ADMINISTRADOR || scope === SCOPE_LEVEL.EMPLEADO;

// Se gestiona un rol de igual o menor privilegio (scope_level mayor o igual); cliente, cualquier rol del panel.
export const canManageScope = (actorScope: number | null, targetScope: number | null): boolean =>
    actorScope !== null && (targetScope === null || actorScope <= targetScope);

/**
 * ¿`user` puede crear/editar un usuario con `role`? Exige la jerarquía por scope_level y el
 * permiso de ese rol — system.full_access cubre el permiso, no la jerarquía.
 */
export const canAssignRole = (
    user: Pick<AuthenticatedUser, 'scope_level' | 'permissions'>,
    role: { key: string; scope_level: number | null },
): boolean => {
    if (!isManagedRole(role.key) || !canManageScope(user.scope_level, role.scope_level)) return false;
    return user.permissions.includes('system.full_access') || user.permissions.includes(ROLE_MANAGE_PERMISSIONS[role.key]);
};
