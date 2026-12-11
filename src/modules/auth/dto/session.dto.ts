import type { User } from '../../users/database/models';

interface LoginAdminResult {
    token: string;
    user: User;
    tenantId: string | null;
    permissions: string[];
    scopeLevel: number | null;
}

// Respuesta del login: usuario por `public_id`, sin password ni PK interna; permisos y alcance son pistas de UI.
export const toLoginAdminDto = ({ token, user, tenantId, permissions, scopeLevel }: LoginAdminResult) => ({
    token,
    user: {
        publicId: user.public_id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        role: user.roleRef?.key ?? null,
        tenantId,
    },
    permissions,
    scopeLevel,
});

interface LoginBookingResult {
    token: string;
    user: User;
}

// Respuesta del login de reservas: usuario por `public_id`, sin password ni PK interna
export const toLoginBookingDto = ({ token, user }: LoginBookingResult) => ({
    token,
    user: {
        publicId: user.public_id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        countryId: user.country_id,
        role: user.roleRef?.key ?? null,
    },
});
