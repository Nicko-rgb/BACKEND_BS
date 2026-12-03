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

// Asignaciones (usuario ↔ entidad) de una empresa y sus sucursales — empresa desde user_company, sucursal desde user_sucursal.
export const findByEntityIds = async (entityIds: number[]): Promise<{ entityId: number; userId: number }[]> => {
    if (entityIds.length === 0) return [];

    const [companies, sucursales] = await Promise.all([
        UserCompany.findAll({ where: { company_id: { [Op.in]: entityIds } }, attributes: ['user_id', 'company_id'] }),
        UserSucursal.findAll({ where: { sucursal_id: { [Op.in]: entityIds } }, attributes: ['user_id', 'sucursal_id'] }),
    ]);

    return [
        ...companies.map((row) => ({ entityId: Number(row.company_id), userId: Number(row.user_id) })),
        ...sucursales.map((row) => ({ entityId: Number(row.sucursal_id), userId: Number(row.user_id) })),
    ];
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
