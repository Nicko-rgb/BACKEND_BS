import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import logger from '../../../config/logger';
import {
    MpOAuthError, exchangeOAuthCode, getOAuthAccount, getOAuthAuthorizationUrl, isSandbox, refreshOAuthToken,
} from '../../../config/mercadopago';
import type { MpAccount, MpOAuthTokens } from '../../../config/mercadopago';
import { decrypt, encrypt } from '../../../shared/utils/encryption';
import { toErrorMessage } from '../../../shared/errors/errorUtils';
import { BadRequestError, ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../../shared/errors/CustomErrors';
import * as CompanyRepository from '../repository/company.repository';
import * as MercadoPagoCredentialRepository from '../repository/mercadoPagoCredential.repository';
import * as UserRepository from '../../users/repository/user.repository';
import { notify } from '../../notificacions/service/notification.service';
import { NotificationEvents } from '../../notificacions/constants/notificationEvents';
import { resolveSucursalForUser } from './entityResolver.service';
import { maskEmail } from '../utils/maskEmail';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { ConnectMercadoPagoInput, MercadoPagoOAuthState } from '../interfaces/paymentConfig.interface';
import type { Company, MercadoPagoCredential } from '../database/models';

const MERCADO_PAGO_COUNTRY_ISO = 'PE';
const STATE_PURPOSE = 'mercadopago_oauth';
const STATE_TTL_MS = 60 * 60 * 1000;
const RENEWAL_WINDOW_MS = 15 * 24 * 60 * 60 * 1000;
// Tiempo hasta la siguiente corrida del job: lo que venza antes se elimina.
const EXPIRATION_WINDOW_MS = 24 * 60 * 60 * 1000;
// Códigos de MercadoPago que indican que la cuenta ya no autoriza a la aplicación.
const REVOKED_CODES = ['invalid_grant', 'unauthorized_client'];

// Sucursal al alcance del usuario y de un país con Mercado Pago.
const resolveMercadoPagoSucursal = async (sucursalPublicId: string, user: AuthenticatedUser) => {
    const sucursal = await resolveSucursalForUser(sucursalPublicId, user);
    if (sucursal.country?.iso_country !== MERCADO_PAGO_COUNTRY_ISO) {
        throw new BadRequestError('Mercado Pago solo está disponible para sucursales de Perú');
    }
    return sucursal;
};

const createState = (sucursalPublicId: string, user: AuthenticatedUser): string => {
    const state: MercadoPagoOAuthState = {
        purpose: STATE_PURPOSE,
        sucursalPublicId,
        userId: String(user.user_id),
        expiresAt: Date.now() + STATE_TTL_MS,
    };
    return Buffer.from(encrypt(JSON.stringify(state))).toString('base64url');
};

const decodeState = (value: string): MercadoPagoOAuthState | null => {
    try {
        return JSON.parse(decrypt(Buffer.from(value, 'base64url').toString()));
    } catch {
        return null;
    }
};

const readState = (value: string, user: AuthenticatedUser): MercadoPagoOAuthState => {
    const state = decodeState(value);
    if (state?.purpose !== STATE_PURPOSE || state.expiresAt < Date.now()) {
        throw new BadRequestError('La solicitud de conexión venció. Vuelve a conectar Mercado Pago.');
    }
    if (state.userId !== String(user.user_id)) {
        throw new ForbiddenError('Esta conexión la inició otro usuario.');
    }
    return state;
};

const exchangeCode = async (code: string): Promise<MpOAuthTokens> => {
    try {
        return await exchangeOAuthCode(code);
    } catch (error: unknown) {
        logger.error(`[MercadoPagoConnection] No se pudo canjear el código: ${toErrorMessage(error)}`);
        if (error instanceof MpOAuthError && error.code === 'invalid_grant') {
            throw new BadRequestError('La autorización de Mercado Pago venció o ya se usó. Vuelve a conectar la cuenta.');
        }
        throw new ServiceUnavailableError('No pudimos conectar con Mercado Pago. Inténtalo de nuevo en unos minutos.');
    }
};

// Titular de la cuenta autorizada; rechaza las cuentas de otro país.
const resolveAccount = async (accessToken: string): Promise<MpAccount> => {
    let account: MpAccount;
    try {
        account = await getOAuthAccount(accessToken);
    } catch (error: unknown) {
        logger.error(`[MercadoPagoConnection] No se pudo consultar la cuenta: ${toErrorMessage(error)}`);
        throw new ServiceUnavailableError('No pudimos verificar la cuenta de Mercado Pago. Vuelve a conectarla en unos minutos.');
    }
    if (account.country_id !== MERCADO_PAGO_COUNTRY_ISO) {
        throw new BadRequestError('Solo se aceptan cuentas de Mercado Pago de Perú. Conecta una cuenta peruana.');
    }
    return account;
};

const toAccountFields = ({ first_name, last_name, nickname, email }: MpAccount) => ({
    mp_account_name: [first_name, last_name].filter(Boolean).join(' ') || nickname || null,
    mp_account_email: email || null,
});

const toTokenFields = (tokens: MpOAuthTokens) => ({
    access_token_encrypted: encrypt(tokens.access_token),
    refresh_token_encrypted: encrypt(tokens.refresh_token),
    public_key: tokens.public_key,
    token_expires_at: new Date(Date.now() + tokens.expires_in * 1000),
});

// Dueño del grupo con los datos comunes a los avisos de Mercado Pago.
const findOwnerNotice = async (tenantId: string) => {
    const company = await CompanyRepository.findOwnerByTenantId(tenantId);
    if (!company?.owner) return null;
    return {
        ownerId: Number(company.owner.user_id),
        ownerEmail: company.owner.email ?? '',
        ownerName: `${company.owner.first_name} ${company.owner.last_name}`,
        companyId: Number(company.company_id),
        companyName: company.name,
        tenantId,
    };
};

// Avisa al dueño que una sucursal conectó o desconectó su cuenta. Nunca lanza.
const notifyAccountChange = async (
    event: typeof NotificationEvents.MERCADO_PAGO_CONNECTED | typeof NotificationEvents.MERCADO_PAGO_DISCONNECTED,
    sucursal: Company,
    account: Pick<MercadoPagoCredential, 'mp_user_id' | 'mp_account_name' | 'mp_account_email'>,
    user: AuthenticatedUser,
): Promise<void> => {
    try {
        const [notice, author] = await Promise.all([findOwnerNotice(sucursal.tenant_id), UserRepository.findById(user.user_id)]);
        if (!notice) return;
        await notify(event, '[Mercado Pago Account]', {
            ...notice,
            companyName: sucursal.parentCompany?.name ?? notice.companyName,
            branchName: sucursal.name,
            accountName: account.mp_account_name ?? `Cuenta ${account.mp_user_id}`,
            accountEmail: maskEmail(account.mp_account_email),
            changedBy: author ? `${author.first_name} ${author.last_name}` : 'Usuario no disponible',
            changedAt: new Date(),
            createdBy: user.user_id,
        });
    } catch (error: unknown) {
        logger.error(`[MercadoPagoConnection] No se pudo avisar al dueño: ${toErrorMessage(error)}`);
    }
};

// URL de Mercado Pago donde la empresa autoriza el cobro para una sucursal.
export const getAuthorizationUrl = async (sucursalPublicId: string, user: AuthenticatedUser): Promise<string> => {
    await resolveMercadoPagoSucursal(sucursalPublicId, user);
    return getOAuthAuthorizationUrl(createState(sucursalPublicId, user));
};

/**
 * Canjea el código de autorización y guarda la cuenta en la sucursal. Las demás sucursales
 * conectadas a la misma cuenta de Mercado Pago reciben los mismos tokens.
 */
export const connect = async ({ code, state }: ConnectMercadoPagoInput, user: AuthenticatedUser) => {
    const { sucursalPublicId } = readState(state, user);
    const sucursal = await resolveMercadoPagoSucursal(sucursalPublicId, user);

    const tokens = await exchangeCode(code);
    const mpUserId = String(tokens.user_id);
    const environment = isSandbox ? 'SANDBOX' : 'PRODUCTION';
    const accountFields = { ...toTokenFields(tokens), ...toAccountFields(await resolveAccount(tokens.access_token)) };

    await sequelize.transaction(async (transaction) => {
        await MercadoPagoCredentialRepository.updateByMpUserId(mpUserId, environment, accountFields, transaction);

        const fields = { ...accountFields, mp_user_id: mpUserId, environment, connected_at: new Date() } as const;
        const existing = await MercadoPagoCredentialRepository.findBySucursalId(sucursal.company_id, transaction);
        if (existing) {
            await MercadoPagoCredentialRepository.update(existing, { ...fields, user_update: user.user_id }, transaction);
            return;
        }
        await MercadoPagoCredentialRepository.create({
            sucursal_id: sucursal.company_id,
            tenant_id: sucursal.tenant_id,
            ...fields,
            user_create: user.user_id,
            user_update: null,
        }, transaction);
    });

    void notifyAccountChange(NotificationEvents.MERCADO_PAGO_CONNECTED, sucursal, { ...accountFields, mp_user_id: mpUserId }, user);
    return sucursal;
};

// Credencial de la sucursal; null si no está conectada.
export const getStatus = async (sucursalPublicId: string, user: AuthenticatedUser) => {
    const sucursal = await resolveMercadoPagoSucursal(sucursalPublicId, user);
    return MercadoPagoCredentialRepository.findBySucursalIdWithUsers(sucursal.company_id);
};

// Elimina la credencial de la sucursal.
export const disconnect = async (sucursalPublicId: string, user: AuthenticatedUser): Promise<void> => {
    const sucursal = await resolveMercadoPagoSucursal(sucursalPublicId, user);
    const credential = await MercadoPagoCredentialRepository.findBySucursalId(sucursal.company_id);
    if (!credential) throw new NotFoundError('La sucursal no tiene una cuenta de Mercado Pago conectada');

    await MercadoPagoCredentialRepository.remove(credential);
    void notifyAccountChange(NotificationEvents.MERCADO_PAGO_DISCONNECTED, sucursal, credential, user);
};

// Avisa a cada dueño qué sucursales debe volver a conectar.
const notifyReconnect = async (credentials: MercadoPagoCredential[]): Promise<void> => {
    const sucursales = await CompanyRepository.findByIds(credentials.map((credential) => Number(credential.sucursal_id)));

    for (const tenantId of new Set(sucursales.map((sucursal) => sucursal.tenant_id))) {
        const notice = await findOwnerNotice(tenantId);
        if (!notice) continue;
        await notify(NotificationEvents.MERCADO_PAGO_RECONNECT, '[Mercado Pago Reconnect]', {
            ...notice,
            branchNames: sucursales.filter((sucursal) => sucursal.tenant_id === tenantId).map((sucursal) => sucursal.name),
            createdBy: notice.ownerId,
        });
    }
};

// Elimina las credenciales que bloquea `lock` y avisa a sus dueños.
const removeCredentials = async (reason: string, lock: (transaction: Transaction) => Promise<MercadoPagoCredential[]>): Promise<void> => {
    const credentials = await sequelize.transaction(async (transaction) => {
        const rows = await lock(transaction);
        await MercadoPagoCredentialRepository.removeByIds(rows.map((row) => row.credential_id), transaction);
        return rows;
    });
    if (credentials.length === 0) return;

    logger.warn(`[MercadoPagoConnection] ${reason} — ${credentials.length} sucursal(es) desconectada(s)`);
    await notifyReconnect(credentials);
};

// La cuenta retiró la autorización: desconecta todas sus sucursales.
export const removeAccount = async (mpUserId: string): Promise<void> => removeCredentials(
    `La cuenta ${mpUserId} retiró la autorización`,
    (transaction) => MercadoPagoCredentialRepository.lockByMpUserId(mpUserId, transaction),
);

// Renueva los tokens de una cuenta en todas sus sucursales, con las filas bloqueadas.
const renewAccount = async (mpUserId: string, expiresBefore: Date): Promise<void> =>
    sequelize.transaction(async (transaction) => {
        const [credential] = await MercadoPagoCredentialRepository.lockExpiring(mpUserId, expiresBefore, transaction);
        if (!credential?.refresh_token_encrypted) return;

        const tokens = await refreshOAuthToken(decrypt(credential.refresh_token_encrypted));
        await MercadoPagoCredentialRepository.updateByMpUserId(mpUserId, 'PRODUCTION', toTokenFields(tokens), transaction);
    });

const isRevoked = (error: unknown) => error instanceof MpOAuthError && REVOKED_CODES.includes(error.code);

/** Renueva las cuentas de producción próximas a vencer y elimina las que retiraron la autorización o vencen sin renovarse; si una falla, sigue con las demás. */
export const renewExpiringAccounts = async (): Promise<void> => {
    const expiresBefore = new Date(Date.now() + RENEWAL_WINDOW_MS);
    const mpUserIds = await MercadoPagoCredentialRepository.findExpiringMpUserIds(expiresBefore);

    for (const mpUserId of mpUserIds) {
        try {
            await renewAccount(mpUserId, expiresBefore).catch((error: unknown) => {
                if (!isRevoked(error)) throw error;
                return removeAccount(mpUserId);
            });
        } catch (error: unknown) {
            logger.error(`[MercadoPagoConnection] No se pudo renovar la cuenta ${mpUserId}: ${toErrorMessage(error)}`);
        }
    }

    await removeCredentials('Credenciales vencidas', (transaction) => MercadoPagoCredentialRepository.lockExpired(
        new Date(Date.now() + EXPIRATION_WINDOW_MS), transaction,
    ));
};
