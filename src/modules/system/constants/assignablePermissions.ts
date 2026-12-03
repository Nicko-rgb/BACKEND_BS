// Permisos que ve en el catálogo un usuario no-system.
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
    'user.client_manage',
    'user.employee_manage',
    'user.administrator_manage',
    'user.profile_edit',

    // ── Reportes ──
    'reports.view',
    'statistics.view',
] as const;
