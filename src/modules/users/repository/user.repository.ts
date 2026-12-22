import { fn, col, where } from 'sequelize';
import type { InferAttributes, CreationAttributes, Transaction } from 'sequelize';
import { User } from '../database/models';

// Correo igual sin distinguir mayúsculas
const emailEquals = (email: string) => where(fn('lower', col('User.email')), email.trim().toLowerCase());

// Usuario con su role_id y su rol (roleRef.key, para el bloqueo de 'cliente' en el login) — ya
// no hace falta eager-cargar directPermissions/companyAssignments acá, authorizationResolver los
// resuelve por su cuenta (con cache) contra dsg_bss_user_permissions/dsg_bss_user_company
// (el rol solo aporta key + scope_level).
export const findByEmailForLogin = async (email: string) => {
    return User.findOne({ where: emailEquals(email), include: [{ association: 'roleRef' }] });
};

// Usuario vinculado a una cuenta social, con su rol.
export const findBySocialForLogin = async (provider: string, socialId: string) => {
    return User.findOne({ where: { social_provider: provider, social_id: socialId }, include: [{ association: 'roleRef' }] });
};

export const findByEmail = async (email: string) => {
    return User.findOne({ where: emailEquals(email) });
};

export const lockById = async (userId: number, transaction: Transaction) => {
    return User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
};

// Crea el usuario dentro de una transacción — usado por el alta de empresa (dueño nuevo).
export const create = async (data: CreationAttributes<User>, transaction: Transaction) => {
    return User.create(data, { transaction });
};

// Busca por PK — SOLO uso interno (auth, FKs, nunca exponer).
export const findById = async (id: number) => {
    return User.findByPk(id, { include: [{ association: 'country' }, { association: 'roleRef' }] });
};

// Rol y estado de un usuario — lo mínimo para resolver su autorización en cada request.
export const findAuthStateById = async (id: number) => {
    return User.findByPk(id, { attributes: ['user_id', 'role_id', 'tenant_id', 'is_enabled'] });
};

// Cambia la contraseña y registra el momento del cambio.
export const updatePassword = async (userId: number, hashedPassword: string, transaction: Transaction) => {
    return User.update(
        { password: hashedPassword, password_changed_at: new Date() },
        { where: { user_id: userId }, transaction }
    );
};

// Actualiza parcialmente la instancia ya cargada y devuelve la misma instancia con los datos frescos.
export const update = async (user: User, data: Partial<InferAttributes<User>>, transaction?: Transaction) => {
    return user.update(data, { transaction });
};

// Solo el id interno de un usuario por su public_id.
export const findIdByPublicId = async (publicId: string) => {
    return User.findOne({ where: { public_id: publicId }, attributes: ['user_id'] });
};

// Borrado lógico: completa deleted_at y conserva la fila para sus FK.
export const softDelete = async (user: User, transaction: Transaction) => {
    await user.destroy({ transaction });
};

// Ids de los usuarios de un tenant: dueño, administradores y empleados.
export const findIdsByTenantId = async (tenantId: string): Promise<number[]> => {
    const users = await User.findAll({ where: { tenant_id: tenantId }, attributes: ['user_id'] });
    return users.map((user) => Number(user.user_id));
};

// Borrado físico de varios usuarios.
export const hardDeleteByIds = async (userIds: number[], transaction: Transaction) => {
    if (userIds.length === 0) return;
    await User.destroy({ where: { user_id: userIds }, force: true, transaction });
};

// Borrado lógico de varios usuarios.
export const softDeleteByIds = async (userIds: number[], transaction: Transaction) => {
    if (userIds.length === 0) return;
    await User.destroy({ where: { user_id: userIds }, transaction });
};
