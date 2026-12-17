import { Op } from 'sequelize';
import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import { UserPermission } from '../database/models';
import { RolePermission } from '../../system/database/models';

// Set efectivo de permisos de un usuario — lo que hay acá ES lo que puede
// hacer (ver authorizationResolver).
export const findKeysByUserId = async (userId: number): Promise<string[]> => {
    const rows = await UserPermission.findAll({ where: { user_id: userId }, attributes: ['permission_key'] });
    return rows.map((row) => row.permission_key);
};

/**
 * Copia la plantilla de permisos del rol (dsg_bss_role_permission) al set
 * efectivo del usuario recién creado. El `grantedBy` es quien lo registra
 * (auditoría). Acepta la transacción del alta para que usuario + permisos
 * nazcan juntos o no nazcan.
 *
 * Después de esto el usuario vive independiente del rol: editar la plantilla
 * NO toca usuarios existentes.
 */
export const grantRoleDefaults = async (
    userId: number,
    roleId: number,
    grantedBy: number | null,
    transaction?: Transaction
): Promise<void> => {
    const template = await RolePermission.findAll({
        where: { role_id: roleId },
        attributes: ['permission_key'],
        transaction,
    });
    if (template.length === 0) return;

    const rows = template.map((row) => ({
        user_id: userId,
        permission_key: row.permission_key,
        granted_by: grantedBy,
    }));

    if (transaction) {
        await UserPermission.bulkCreate(rows, { transaction, ignoreDuplicates: true });
        return;
    }
    await sequelize.transaction(async (t) => {
        await UserPermission.bulkCreate(rows, { transaction: t, ignoreDuplicates: true });
    });
};

// Otorga y quita permisos del set de un usuario en una sola transacción.
export const applyChanges = async (userId: number, grant: string[], revoke: string[], grantedBy: number): Promise<void> => {
    await sequelize.transaction(async (transaction) => {
        if (revoke.length > 0) {
            await UserPermission.destroy({ where: { user_id: userId, permission_key: { [Op.in]: revoke } }, transaction });
        }
        if (grant.length > 0) {
            await UserPermission.bulkCreate(
                grant.map((permission_key) => ({ user_id: userId, permission_key, granted_by: grantedBy })),
                { transaction, ignoreDuplicates: true },
            );
        }
    });
};

// Quita todos los permisos de un usuario.
export const removeAllByUserId = async (userId: number, transaction: Transaction): Promise<void> => {
    await UserPermission.destroy({ where: { user_id: userId }, transaction });
};

// Quita todos los permisos de varios usuarios.
export const removeAllByUserIds = async (userIds: number[], transaction: Transaction): Promise<void> => {
    if (userIds.length === 0) return;
    await UserPermission.destroy({ where: { user_id: { [Op.in]: userIds } }, transaction });
};
