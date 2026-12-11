import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import type { CreationAttributes } from 'sequelize';
import sequelize from '../../../config/db';
import { verifyGoogleIdToken } from '../../../config/googleAuth';
import { verifyFacebookAccessToken } from '../../../config/facebookAuth';
import * as AuthSessionRepository from '../repository/authSession.repository';
import * as UserRepository from '../../users/repository/user.repository';
import * as RoleRepository from '../../system/repository/role.repository';
import { assertCountryAvailable, assertEmailAvailable } from '../../users/service/user.service';
import { resolveAuthorization } from './authorizationResolver.service';
import { UnauthorizedError, ForbiddenError, BadRequestError, ConflictError } from '../../../shared/errors/CustomErrors';
import { CLIENT_ROLE_KEY } from '../../../shared/utils/roleHierarchy';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { User } from '../../users/database/models';

interface LoginInput {
    email: string;
    password: string;
}

interface RegisterBookingInput {
    first_name: string;
    last_name: string;
    email: string;
    password: string;
    phone: string;
    country_id: number;
}

interface SocialLoginInput {
    credential: string;
    country_id?: number;
}

interface SocialProfile {
    provider: 'google' | 'facebook';
    socialId: string;
    email: string | null;
    firstName: string;
    lastName: string;
}

type App = NonNullable<AuthenticatedUser['app']>;

const JWT_EXPIRES_BY_APP: Record<App, string | undefined> = {
    admin: process.env.JWT_EXPIRES,
    booking: process.env.JWT_EXPIRES_BOOKING,
};

// Hash de relleno para comparar cuando el correo no existe
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('dummy-password', 10);

const verifyCredentials = async ({ email, password }: LoginInput): Promise<User> => {
    const user = await UserRepository.findByEmailForLogin(email);

    const passwordMatches = await bcrypt.compare(password, user?.password ?? DUMMY_PASSWORD_HASH);
    if (!user || !passwordMatches) {
        throw new UnauthorizedError('Credenciales inválidas');
    }

    return user;
};

/**
 * Firma el JWT con la app de origen y registra la sesión (jti) — bajo lock del usuario,
 * falla si password, rol o estado cambiaron entre la verificación y la firma.
 */
const openSession = async (user: User, app: App) => {
    const userId = user.user_id;
    const payload: Pick<AuthenticatedUser, 'user_id' | 'role_id' | 'app'> = {
        user_id: userId,
        role_id: user.role_id,
        app,
    };

    return sequelize.transaction(async (transaction) => {
        const currentUser = await UserRepository.lockById(userId, transaction);
        if (!currentUser || !currentUser.is_enabled || currentUser.password !== user.password || currentUser.role_id !== user.role_id) {
            throw new UnauthorizedError('Las credenciales cambiaron. Vuelve a iniciar sesión.');
        }
        const jti = randomUUID();
        const signedToken = jwt.sign(payload, process.env.JWT_SECRET as string, {
            expiresIn: JWT_EXPIRES_BY_APP[app] as jwt.SignOptions['expiresIn'],
            jwtid: jti,
            algorithm: 'HS256',
        });
        const decoded = jwt.decode(signedToken) as jwt.JwtPayload;
        if (!decoded.exp || decoded.exp <= Math.floor(Date.now() / 1000)) {
            throw new Error('La duración del JWT debe ser positiva y válida.');
        }
        await AuthSessionRepository.create(jti, userId, new Date(decoded.exp * 1000), transaction);
        return signedToken;
    });
};

// Login del panel admin — todos los roles excepto 'cliente'
export const loginAdmin = async (credentials: LoginInput) => {
    const user = await verifyCredentials(credentials);

    if (user.roleRef?.key === CLIENT_ROLE_KEY) {
        throw new ForbiddenError('Este usuario no tiene acceso a esta app');
    }
    if (!user.is_enabled) {
        throw new ForbiddenError('Usuario deshabilitado');
    }

    const { permissions, scopeLevel, tenantId } = await resolveAuthorization(user.user_id);
    const token = await openSession(user, 'admin');

    return { token, user, tenantId, permissions, scopeLevel };
};

// Solo clientes habilitados entran al portal de reservas
const assertBookingAccess = (user: User) => {
    if (user.roleRef?.key !== CLIENT_ROLE_KEY) {
        throw new ForbiddenError('No tienes acceso aquí. Ingresa desde la app de administración');
    }
    if (!user.is_enabled) {
        throw new ForbiddenError('Usuario deshabilitado');
    }
};

// Crea un usuario 'cliente' (sin permisos) y lo devuelve con su rol
const createClient = async (data: Omit<CreationAttributes<User>, 'role_id'>) => {
    const role = await RoleRepository.findByKey(CLIENT_ROLE_KEY);
    if (!role?.is_active) throw new BadRequestError('El registro de clientes no está disponible en este momento.');

    const userId = await sequelize.transaction(async (transaction) => {
        const created = await UserRepository.create({
            ...data,
            role_id: role.role_id,
            is_enabled: true,
            source_from: 'booking',
        }, transaction);
        return created.user_id;
    });

    return (await UserRepository.findById(userId))!;
};

/**
 * Cliente de una cuenta social: por proveedor + id; si no, por correo (vincula la cuenta si no tiene
 * otra red); si no existe, lo registra con nombre, id de la red y correo si lo hay.
 */
const findOrCreateSocialClient = async (profile: SocialProfile, countryId?: number) => {
    const linked = await UserRepository.findBySocialForLogin(profile.provider, profile.socialId);
    if (linked) return linked;

    const existing = profile.email ? await UserRepository.findByEmail(profile.email) : null;
    if (existing?.deleted_at) throw new ConflictError('Este correo pertenece a una cuenta eliminada.');

    if (existing) {
        const user = (await UserRepository.findByEmailForLogin(existing.email!))!;
        assertBookingAccess(user);
        if (!user.social_id) await UserRepository.update(user, { social_id: profile.socialId, social_provider: profile.provider });
        return user;
    }

    if (countryId) await assertCountryAvailable(countryId);

    return createClient({
        first_name: profile.firstName,
        last_name: profile.lastName,
        email: profile.email,
        social_id: profile.socialId,
        social_provider: profile.provider,
        country_id: countryId ?? null,
    });
};

// Login del portal de reservas — solo rol 'cliente'
export const loginBooking = async (credentials: LoginInput) => {
    const user = await verifyCredentials(credentials);
    assertBookingAccess(user);

    const token = await openSession(user, 'booking');

    return { token, user };
};

// Alta de cliente desde el portal de reservas — crea la cuenta y abre su sesión
export const registerBooking = async ({ password, ...person }: RegisterBookingInput) => {
    await assertEmailAvailable(person.email);
    await assertCountryAvailable(person.country_id);

    const user = await createClient({ ...person, password: await bcrypt.hash(password, 10) });
    const token = await openSession(user, 'booking');

    return { token, user };
};

// Login o registro rápido con una cuenta social ya verificada
const loginSocial = async (profile: SocialProfile, countryId?: number) => {
    const user = await findOrCreateSocialClient(profile, countryId);
    assertBookingAccess(user);

    const token = await openSession(user, 'booking');

    return { token, user };
};

// Login o registro rápido con el botón oficial de Google (ID token)
export const loginGoogle = async ({ credential, country_id }: SocialLoginInput) => {
    const payload = await verifyGoogleIdToken(credential).catch(() => undefined);
    if (!payload?.sub || !payload.email || !payload.email_verified) {
        throw new UnauthorizedError('No se pudo verificar tu cuenta de Google');
    }

    return loginSocial({
        provider: 'google',
        socialId: payload.sub,
        email: payload.email.toLowerCase(),
        firstName: payload.given_name ?? payload.name ?? payload.email,
        lastName: payload.family_name ?? '',
    }, country_id);
};

// Login o registro rápido con Facebook (access token del SDK); sin correo se registra solo por su id
export const loginFacebook = async ({ credential, country_id }: SocialLoginInput) => {
    const profile = await verifyFacebookAccessToken(credential).catch(() => null);
    if (!profile) throw new UnauthorizedError('No se pudo verificar tu cuenta de Facebook');

    return loginSocial({
        provider: 'facebook',
        socialId: profile.id,
        email: profile.email?.toLowerCase() ?? null,
        firstName: profile.first_name ?? profile.name ?? 'Cliente',
        lastName: profile.last_name ?? '',
    }, country_id);
};

export const logout = async (user: AuthenticatedUser): Promise<void> => {
    if (!user.jti) throw new UnauthorizedError('Sesión inválida');
    await AuthSessionRepository.revoke(user.jti, user.user_id);
};
