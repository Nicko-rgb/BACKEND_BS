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
