import type { InferAttributes, CreationAttributes, Transaction } from 'sequelize';
import { User } from '../database/models';

// Usuario con su role_id y su rol (roleRef.key, para el bloqueo de 'cliente' en el login) — ya
// no hace falta eager-cargar directPermissions/companyAssignments acá, authorizationResolver los
// resuelve por su cuenta (con cache) contra dsg_bss_user_permissions/dsg_bss_user_company
// (el rol solo aporta key + scope_level).
export const findByEmailForLogin = async (email: string) => {
    return User.findOne({ where: { email }, include: [{ association: 'roleRef' }] });
};

// Busca por correo — usado para bloquear un alta con un correo ya registrado.
export const findByEmail = async (email: string) => {
    return User.findOne({ where: { email } });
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

// Usuarios que pertenecen a un tenant — cupo `maxUsers` del plan.
export const countByTenantId = async (tenantId: string, transaction?: Transaction): Promise<number> => {
    return User.count({ where: { tenant_id: tenantId }, transaction });
};

// Usuarios de un tenant con su país y su rol.
export const findByTenantId = async (tenantId: string) => {
    return User.findAll({
        where: { tenant_id: tenantId },
        include: [{ association: 'country' }, { association: 'roleRef' }],
        order: [['first_name', 'ASC'], ['last_name', 'ASC']],
    });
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
