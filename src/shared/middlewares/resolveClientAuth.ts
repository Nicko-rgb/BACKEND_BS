import type { Request, Response, NextFunction } from 'express';
import { authenticateToken } from './verificarTokenAuth';
import { resolveAuthorization as resolve } from '../../modules/auth/service/authorizationResolver.service';
import { CLIENT_ROLE_KEY } from '../utils/roleHierarchy';
import { ForbiddenError, UnauthorizedError } from '../errors/CustomErrors';

/**
 * Sesión del portal de reservas: token de la app 'booking' de un usuario habilitado que sigue siendo
 * 'cliente', resuelto en cada request. Sin permisos — el service lo limita a sus datos por req.user.user_id.
 */
export const resolveClientAuth = () => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        await authenticateToken(req, res);

        if (!req.user) {
            throw new UnauthorizedError('Autenticación requerida');
        }

        if (req.user.app !== 'booking') {
            throw new ForbiddenError('Esta sesión no tiene acceso al portal de reservas', null, 'APP_DENIED');
        }

        const resolved = await resolve(req.user.user_id);
        if (resolved.roleKey !== CLIENT_ROLE_KEY) {
            throw new ForbiddenError('No tienes acceso aquí. Ingresa desde la app de administración', null, 'APP_DENIED');
        }

        req.user.role_id = resolved.roleId;
        req.user.role = resolved.roleKey;
        req.user.scope_level = null;
        req.user.tenant_id = null;
        req.user.permissions = [];
    } catch (error) {
        next(error);
        return;
    }

    next();
};

// Como resolveClientAuth, pero sin header Authorization sigue como invitado (sin req.user).
export const resolveOptionalClientAuth = () => {
    const required = resolveClientAuth();
    return (req: Request, res: Response, next: NextFunction): Promise<void> | void =>
        req.headers.authorization ? required(req, res, next) : next();
};
