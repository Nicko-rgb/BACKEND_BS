import { Op } from 'sequelize';
import type { CreationAttributes, InferAttributes, Transaction } from 'sequelize';
import { MercadoPagoCredential } from '../database/models';

type CredentialFields = InferAttributes<MercadoPagoCredential>;

// Credenciales de producción renovables que vencen antes de la fecha.
const expiringWhere = (expiresBefore: Date) => ({
    environment: 'PRODUCTION' as const,
    refresh_token_encrypted: { [Op.ne]: null },
    token_expires_at: { [Op.lt]: expiresBefore },
});

// Credencial por sucursal_id (unique → una por sucursal).
export const findBySucursalId = async (sucursalId: number, transaction?: Transaction) => {
    return MercadoPagoCredential.findOne({ where: { sucursal_id: sucursalId }, transaction });
};

// Credencial de la sucursal con los usuarios que la crearon y actualizaron.
export const findBySucursalIdWithUsers = async (sucursalId: number) => {
    const attributes = ['user_id', 'first_name', 'last_name'];
    return MercadoPagoCredential.findOne({
        where: { sucursal_id: sucursalId },
        include: [{ association: 'creator', attributes }, { association: 'updater', attributes }],
    });
};

// Cuentas de Mercado Pago con credenciales por renovar, sin repetir.
export const findExpiringMpUserIds = async (expiresBefore: Date): Promise<string[]> => {
    const rows = await MercadoPagoCredential.findAll({
        where: { ...expiringWhere(expiresBefore), mp_user_id: { [Op.ne]: null } },
        attributes: ['mp_user_id'],
        group: ['mp_user_id'],
    });
    return rows.map((row) => String(row.mp_user_id));
};

// Bloquea las credenciales por renovar de una cuenta.
export const lockExpiring = async (mpUserId: string, expiresBefore: Date, transaction: Transaction) => {
    return MercadoPagoCredential.findAll({
        where: { ...expiringWhere(expiresBefore), mp_user_id: mpUserId },
        order: [['credential_id', 'ASC']],
        lock: transaction.LOCK.UPDATE,
        transaction,
    });
};

// Una credencial de la cuenta de Mercado Pago (todas sus sucursales comparten token).
export const findByMpUserId = async (mpUserId: string) => MercadoPagoCredential.findOne({ where: { mp_user_id: mpUserId } });

// Bloquea las credenciales de una cuenta en todas sus sucursales.
export const lockByMpUserId = async (mpUserId: string, transaction: Transaction) => {
    return MercadoPagoCredential.findAll({ where: { mp_user_id: mpUserId }, lock: transaction.LOCK.UPDATE, transaction });
};

// Bloquea las credenciales de cualquier ambiente que vencen antes de la fecha.
export const lockExpired = async (expiresBefore: Date, transaction: Transaction) => {
    return MercadoPagoCredential.findAll({
        where: { token_expires_at: { [Op.lt]: expiresBefore } }, lock: transaction.LOCK.UPDATE, transaction,
    });
};

export const create = async (data: CreationAttributes<MercadoPagoCredential>, transaction?: Transaction) => {
    return MercadoPagoCredential.create(data, { transaction });
};

export const update = async (
    credential: MercadoPagoCredential,
    data: Partial<CredentialFields>,
    transaction?: Transaction,
) => {
    return credential.update(data, { transaction });
};

// Actualiza todas las sucursales conectadas a la misma cuenta de Mercado Pago.
export const updateByMpUserId = async (
    mpUserId: string,
    environment: CredentialFields['environment'],
    data: Partial<CredentialFields>,
    transaction: Transaction,
) => {
    return MercadoPagoCredential.update(data, { where: { mp_user_id: mpUserId, environment }, transaction });
};

export const remove = async (credential: MercadoPagoCredential, transaction?: Transaction) => {
    return credential.destroy({ transaction });
};

export const removeByIds = async (credentialIds: number[], transaction: Transaction) => {
    await MercadoPagoCredential.destroy({ where: { credential_id: { [Op.in]: credentialIds } }, transaction });
};

export const removeBySucursalIds = async (sucursalIds: number[], transaction: Transaction) => {
    if (sucursalIds.length === 0) return;
    await MercadoPagoCredential.destroy({ where: { sucursal_id: { [Op.in]: sucursalIds } }, transaction });
};
