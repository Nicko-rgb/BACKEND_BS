import type { Request, Response, NextFunction } from 'express';
import { authenticateToken } from './verificarTokenAuth';
import { resolveAuthorization as resolve } from '../../modules/auth/service/authorizationResolver.service';
import { CLIENT_ROLE_KEY } from '../utils/roleHierarchy';
import { ForbiddenError, UnauthorizedError } from '../errors/CustomErrors';

/**
 * Sesión del panel o del portal, resuelta según la app del token: el portal queda como cliente sin permisos
 * ni alcance; el panel con su rol, alcance y permisos vigentes. No exige permisos: el service limita el acceso.
 */
export const resolveSessionAuth = () => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        await authenticateToken(req, res);
        if (!req.user) throw new UnauthorizedError('Autenticación requerida');

        const resolved = await resolve(req.user.user_id);
        const isClient = req.user.app === 'booking';
        if (isClient && resolved.roleKey !== CLIENT_ROLE_KEY) {
            throw new ForbiddenError('No tienes acceso aquí. Ingresa desde la app de administración', null, 'APP_DENIED');
        }

        req.user.role_id = resolved.roleId;
        req.user.role = resolved.roleKey;
        req.user.scope_level = isClient ? null : resolved.scopeLevel;
        req.user.tenant_id = isClient ? null : resolved.tenantId;
        req.user.permissions = isClient ? [] : resolved.permissions;
    } catch (error) {
        next(error);
        return;
    }

    next();
};
