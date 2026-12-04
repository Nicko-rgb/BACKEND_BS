import type { AuthenticatedUser } from '../types/auth';

// Niveles de dsg_bss_role.scope_level (ver system/database/seeders/002_role.ts); cliente es null.
export const SCOPE_LEVEL = { SYSTEM: 1, SUPER_ADMIN: 2, ADMINISTRADOR: 3, EMPLEADO: 4 } as const;

// Permiso que exige gestionar a un usuario según el scope_level de su rol.
const TARGET_PERMISSION: Record<number, string> = {
    [SCOPE_LEVEL.ADMINISTRADOR]: 'user.administrator_manage',
    [SCOPE_LEVEL.EMPLEADO]: 'user.employee_manage',
};
const CLIENT_PERMISSION = 'user.client_manage';

type Actor = Pick<AuthenticatedUser, 'scope_level' | 'permissions'>;

const isSystemActor = (actor: Actor): boolean => actor.scope_level === SCOPE_LEVEL.SYSTEM;

/**
 * ¿Puede `actor` gestionar a un usuario con ese scope_level? system gestiona a todos; super_admin
 * solo lo gestiona system o él mismo; el resto exige un rol igual o inferior y su permiso por rol.
 */
export const canManageUser = (actor: Actor, target: { scopeLevel: number | null; isSelf: boolean }): boolean => {
    if (isSystemActor(actor)) return true;
    if (target.isSelf) return actor.scope_level === SCOPE_LEVEL.SUPER_ADMIN;
    if (target.scopeLevel === null) return actor.permissions.includes(CLIENT_PERMISSION);
    if (target.scopeLevel <= SCOPE_LEVEL.SUPER_ADMIN) return false;
    if (actor.scope_level === null || actor.scope_level > target.scopeLevel) return false;
    return actor.permissions.includes(TARGET_PERMISSION[target.scopeLevel]);
};

// Roles que se crean desde gestión de usuarios: system (solo por system), administrador y empleado.
export const canCreateRole = (actor: Actor, role: { scope_level: number | null; is_active: boolean }): boolean => {
    if (!role.is_active || role.scope_level === null) return false;
    if (role.scope_level === SCOPE_LEVEL.SYSTEM) return isSystemActor(actor);
    if (role.scope_level === SCOPE_LEVEL.SUPER_ADMIN) return false;
    return canManageUser(actor, { scopeLevel: role.scope_level, isSelf: false });
};

// Solo administradores y empleados se eliminan, nunca uno mismo.
export const canDeleteUser = (actor: Actor, target: { scopeLevel: number | null; isSelf: boolean }): boolean =>
    !target.isSelf
    && (target.scopeLevel === SCOPE_LEVEL.ADMINISTRADOR || target.scopeLevel === SCOPE_LEVEL.EMPLEADO)
    && canManageUser(actor, target);
