import type { AuthenticatedUser } from '../types/auth';

// Niveles de dsg_bss_role.scope_level (ver system/database/seeders/002_role.ts); cliente es null.
export const SCOPE_LEVEL = { SYSTEM: 1, SUPER_ADMIN: 2, ADMINISTRADOR: 3, EMPLEADO: 4 } as const;

// Rol de los usuarios del portal de reservas — sin permisos, solo operan sobre sus propios datos.
export const CLIENT_ROLE_KEY = 'cliente';

// Permiso que exige gestionar a un usuario según el scope_level de su rol.
const TARGET_PERMISSION: Record<number, string> = {
    [SCOPE_LEVEL.ADMINISTRADOR]: 'user.administrator_manage',
    [SCOPE_LEVEL.EMPLEADO]: 'user.employee_manage',
};
const CLIENT_PERMISSION = 'user.client_manage';

const SYSTEM_ROLE_KEY = 'system';

type Actor = Pick<AuthenticatedUser, 'role' | 'scope_level' | 'permissions'>;
type Target = { roleKey: string | null; scopeLevel: number | null; isSelf: boolean };

// Al rol system solo lo toca otro system, aunque el actor sea de plataforma y tenga permisos de usuarios.
const isSystemOnly = (actor: Actor, roleKey: string | null): boolean => roleKey === SYSTEM_ROLE_KEY && actor.role !== SYSTEM_ROLE_KEY;

// Usuario de plataforma (nivel 1): alcance sobre todos los roles; sus acciones las limitan solo sus permisos.
const isPlatformActor = (actor: Actor): boolean => actor.scope_level === SCOPE_LEVEL.SYSTEM;

/**
 * ¿Puede `actor` gestionar a ese usuario? system solo lo gestiona system; plataforma gestiona al resto; super_admin
 * solo lo gestiona plataforma o él mismo; el resto exige un rol igual o inferior y su permiso por rol.
 */
export const canManageUser = (actor: Actor, target: Target): boolean => {
    if (isSystemOnly(actor, target.roleKey)) return false;
    if (isPlatformActor(actor)) return true;
    if (target.isSelf) return actor.scope_level === SCOPE_LEVEL.SUPER_ADMIN;
    if (target.scopeLevel === null) return actor.permissions.includes(CLIENT_PERMISSION);
    if (target.scopeLevel <= SCOPE_LEVEL.SUPER_ADMIN) return false;
    if (actor.scope_level === null || actor.scope_level > target.scopeLevel) return false;
    return actor.permissions.includes(TARGET_PERMISSION[target.scopeLevel]);
};

// Roles que se crean desde gestión de usuarios: de plataforma (solo por plataforma), administrador y empleado.
export const canCreateRole = (actor: Actor, role: { key: string; scope_level: number | null; is_active: boolean }): boolean => {
    if (!role.is_active || role.scope_level === null || isSystemOnly(actor, role.key)) return false;
    if (role.scope_level === SCOPE_LEVEL.SYSTEM) return isPlatformActor(actor);
    if (role.scope_level === SCOPE_LEVEL.SUPER_ADMIN) return false;
    return canManageUser(actor, { roleKey: role.key, scopeLevel: role.scope_level, isSelf: false });
};

// Se elimina cualquier rol que se gestione salvo el dueño y el cliente, nunca uno mismo; system solo lo elimina otro system.
export const canDeleteUser = (actor: Actor, target: Target): boolean =>
    !target.isSelf
    && target.scopeLevel !== null
    && target.scopeLevel !== SCOPE_LEVEL.SUPER_ADMIN
    && canManageUser(actor, target);
