import { Op, QueryTypes } from 'sequelize';
import type { CreationAttributes, Transaction } from 'sequelize';
import { UserCompany, UserSucursal } from '../database/models';
import sequelize from '../../../config/db';

/**
 * Acceso explícito por entidad. Dos tablas, un mismo concepto:
 *   - dsg_bss_user_company  → usuario ↔ empresa raíz.
 *   - dsg_bss_user_sucursal → usuario ↔ sucursal.
 * Son las dos fuentes de verdad del alcance (sin herencia por rol ni por tenant);
 * el dueño del tenant se declara en `dsg_bss_company.owner_user_id`, no acá.
 * Viven en un solo repositorio porque ambas responden a la misma operación:
 * asignar y resolver el conjunto de entidades al que llega un usuario.
 */

// ── Asignaciones ──────────────────────────────────────────────────────────────

// Asigna un usuario a una empresa raíz dentro de una transacción.
export const create = async (data: CreationAttributes<UserCompany>, transaction: Transaction) => {
    return UserCompany.create(data, { transaction });
};

// Asigna un usuario a una sucursal — usado por el alta de sucursal para el auto-grant del dueño.
export const createSucursal = async (data: CreationAttributes<UserSucursal>, transaction: Transaction) => {
    return UserSucursal.create(data, { transaction });
};

// Asigna un usuario a varias empresas raíz y sucursales.
export const assignEntities = async (
    userId: number,
    tenantId: string,
    entities: { entityId: number; isBranch: boolean }[],
    createdBy: number,
    transaction: Transaction,
) => {
    const base = { user_id: userId, tenant_id: tenantId, created_by: createdBy };
    await Promise.all([
        UserCompany.bulkCreate(entities.filter((e) => !e.isBranch).map((e) => ({ ...base, company_id: e.entityId })), { transaction }),
        UserSucursal.bulkCreate(entities.filter((e) => e.isBranch).map((e) => ({ ...base, sucursal_id: e.entityId })), { transaction }),
    ]);
};

// Quita las asignaciones de un usuario sobre estas entidades.
export const removeEntities = async (userId: number, entityIds: number[], transaction: Transaction) => {
    if (entityIds.length === 0) return;
    await Promise.all([
        UserCompany.destroy({ where: { user_id: userId, company_id: { [Op.in]: entityIds } }, transaction }),
        UserSucursal.destroy({ where: { user_id: userId, sucursal_id: { [Op.in]: entityIds } }, transaction }),
    ]);
};

// Quita las asignaciones de todos los usuarios sobre estas entidades.
export const removeByEntityIds = async (entityIds: number[], transaction: Transaction) => {
    if (entityIds.length === 0) return;
    await Promise.all([
        UserCompany.destroy({ where: { company_id: { [Op.in]: entityIds } }, transaction }),
        UserSucursal.destroy({ where: { sucursal_id: { [Op.in]: entityIds } }, transaction }),
    ]);
};

// Quita todas las asignaciones de un usuario.
export const removeAllByUserId = async (userId: number, transaction: Transaction) => {
    await Promise.all([
        UserCompany.destroy({ where: { user_id: userId }, transaction }),
        UserSucursal.destroy({ where: { user_id: userId }, transaction }),
    ]);
};

// ── Lecturas ──────────────────────────────────────────────────────────────────

// Ids de entidad (empresa raíz o sucursal) con asignación activa de un usuario.
export const findActiveEntityIdsByUserId = async (userId: number, transaction?: Transaction): Promise<number[]> => {
    const [companies, sucursales] = await Promise.all([
        UserCompany.findAll({ where: { user_id: userId }, attributes: ['company_id'], transaction }),
        UserSucursal.findAll({ where: { user_id: userId }, attributes: ['sucursal_id'], transaction }),
    ]);

    // BIGINT — Sequelize lo devuelve como string, se normaliza a number.
    return [
        ...companies.map((row) => Number(row.company_id)),
        ...sucursales.map((row) => Number(row.sucursal_id)),
    ];
};

/**
 * ¿Tiene el usuario una asignación activa sobre esta entidad? Una sola lectura EXISTS:
 * `company_id` y `sucursal_id` comparten el PK de `dsg_bss_company`, así que el id se
 * busca en ambas tablas sin conocer el tipo. Chequeo estricto por entidad — sin herencia.
 */
export const hasEntityAssignment = async (userId: number, entityId: number, transaction?: Transaction): Promise<boolean> => {
    const [row] = await sequelize.query<{ has_access: boolean }>(`
        SELECT EXISTS(
            SELECT 1 FROM dsg_bss_user_company  WHERE user_id = :userId AND company_id  = :entityId
            UNION ALL
            SELECT 1 FROM dsg_bss_user_sucursal WHERE user_id = :userId AND sucursal_id = :entityId
        ) AS has_access`, { replacements: { userId, entityId }, type: QueryTypes.SELECT, transaction });

    return row?.has_access === true;
};

// Ids de los usuarios con asignación en alguna de estas entidades.
export const findUserIdsByEntityIds = async (entityIds: number[]): Promise<number[]> => {
    if (entityIds.length === 0) return [];

    const [companies, sucursales] = await Promise.all([
        UserCompany.findAll({ where: { company_id: { [Op.in]: entityIds } }, attributes: ['user_id'] }),
        UserSucursal.findAll({ where: { sucursal_id: { [Op.in]: entityIds } }, attributes: ['user_id'] }),
    ]);

    return [...new Set([...companies, ...sucursales].map((row) => Number(row.user_id)))];
};

/**
 * Usuarios distintos asignados a cada empresa raíz o a alguna de sus sucursales — cupo `maxUsers`.
 * Un usuario sin asignaciones no cuenta en ninguna empresa.
 */
export const countUsersByRootIds = async (rootIds: number[], transaction?: Transaction): Promise<Map<number, number>> => {
    if (rootIds.length === 0) return new Map();

    const rows = await sequelize.query<{ rootId: string; total: number }>(`
        SELECT root_id AS "rootId", COUNT(DISTINCT user_id)::integer AS total
        FROM (
            SELECT uc.company_id AS root_id, uc.user_id
            FROM dsg_bss_user_company uc
            WHERE uc.company_id IN (:rootIds)
            UNION ALL
            SELECT c.parent_company_id AS root_id, us.user_id
            FROM dsg_bss_user_sucursal us
            JOIN dsg_bss_company c ON c.company_id = us.sucursal_id
            WHERE c.parent_company_id IN (:rootIds)
        ) assigned
        GROUP BY root_id`, { replacements: { rootIds }, type: QueryTypes.SELECT, transaction });

    return new Map(rows.map((row) => [Number(row.rootId), row.total]));
};

// Filas de un usuario en user_company y user_sucursal, con su fecha de asignación.
export const findByUserId = async (userId: number): Promise<{ entityId: number; assignedAt: Date }[]> => {
    const [companies, sucursales] = await Promise.all([
        UserCompany.findAll({ where: { user_id: userId }, attributes: ['company_id', 'created_at'] }),
        UserSucursal.findAll({ where: { user_id: userId }, attributes: ['sucursal_id', 'created_at'] }),
    ]);

    return [
        ...companies.map((row) => ({ entityId: Number(row.company_id), assignedAt: row.created_at })),
        ...sucursales.map((row) => ({ entityId: Number(row.sucursal_id), assignedAt: row.created_at })),
    ];
};
