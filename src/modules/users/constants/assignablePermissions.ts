/**
 * Permisos que un usuario no-system puede repartir — mapeo manual. Filtra el catálogo del picker
 * (GET /users/permissions/assignable) y valida el PUT de permisos de un usuario.
 * Quedan fuera: módulo `system`, `plan.manage`, `user.permission_manage`, `user.delete` y `company.delete` (solo por plantilla de rol).
 */

export const SYSTEM_FULL_ACCESS = 'system.full_access';

export const ASSIGNABLE_PERMISSION_KEYS = [
    // ── Reservas ──
    'booking.create',
    'booking.view',
    'booking.confirm',
    'booking.cancel',

    // ── Pagos ──
    'payment.create',
    'payment.view',
    'payment.confirmed',
    'payment.refused',
    'payment.account_manage',

    // ── Empresa ──
    'company.view',
    'company.create',
    'company.edit',

    // ── Sucursal ──
    'sucursal.view',
    'sucursal.create',
    'sucursal.edit',
    'sucursal.config',
    'sucursal.rating_manage',

    // ── Espacios deportivos ──
    'space.view',
    'space.create',
    'space.edit',
    'space.business_hour_manage',
    'space.media_manage',

    // ── Usuarios ──
    'user.view',
    'user.create',
    'user.edit',
    'user.client_manage',
    'user.employee_manage',
    'user.administrator_manage',
    'user.profile_edit',

    // ── Reportes ──
    'reports.view',
    'statistics.view',
] as const;

// ¿Puede un usuario no-system otorgar esta key a otro usuario?
export const isAssignablePermission = (key: string): boolean =>
    (ASSIGNABLE_PERMISSION_KEYS as readonly string[]).includes(key);