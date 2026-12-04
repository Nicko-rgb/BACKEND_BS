import bcrypt from 'bcryptjs';
import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import * as UsersManageRepository from '../repository/usersManage.repository';
import * as UserRepository from '../repository/user.repository';
import * as UserPermissionRepository from '../repository/userPermission.repository';
import * as UserCompanyRepository from '../repository/userCompany.repository';
import * as RoleRepository from '../../system/repository/role.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertCompanyUserLimits } from '../../saas/service/planLimits.service';
import { assertCountryAvailable, getById } from './user.service';
import { canDelete, canManage, findManageableUser, findVisibleUser, isSelf, resolveEntityScope, resolveListScope } from './userAccess.service';
import { hasFullCompanyAccess } from '../../../shared/utils/accessScope';
import { SCOPE_LEVEL, canCreateRole } from '../../../shared/utils/roleHierarchy';
import { invalidateUserAuthCache } from '../../../shared/utils/authorizationCache';
import { BadRequestError, ConflictError, ForbiddenError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { User } from '../database/models';
import type {
    AssignableEntity, CreateUserInput, ListUsersQuery, ManagedUserRow, UpdateUserInput, UserDetail, UserTreeCompany,
} from '../interfaces/usersManage.interface';

interface ResolvedAssignment {
    tenantId: string;
    scope: number[];
    entities: { entityId: number; rootId: number; isBranch: boolean }[];
}

// Empresa raíz de una entidad: ella misma o la empresa padre de la sucursal.
const rootOf = (entity: { company_id: number; parent_company_id: number | null }): number =>
    Number(entity.parent_company_id ?? entity.company_id);

const assertEmailAvailable = async (email: string, exceptUserId?: number) => {
    const existing = await UserRepository.findByEmail(email);
    if (existing && Number(existing.user_id) !== exceptUserId) {
        throw new ConflictError('Ya existe un usuario registrado con este correo electrónico.');
    }
};

// Empresas raíz con sus sucursales; incluye la empresa padre de una sucursal aunque no esté en `ids`.
const loadRootTree = async (ids: number[]) => {
    const entities = await CompanyRepository.findLocationsByIds(ids);
    const known = new Set(ids);
    const missingParents = [...new Set(entities.map((entity) => Number(entity.parent_company_id)).filter((id) => id && !known.has(id)))];
    const all = [...entities, ...await CompanyRepository.findLocationsByIds(missingParents)];

    return all
        .filter((entity) => !entity.parent_company_id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((company) => ({
            company,
            sucursales: all.filter((entity) => Number(entity.parent_company_id) === Number(company.company_id)),
        }));
};

const buildAssignmentTree = async (userId: number): Promise<UserTreeCompany[]> => {
    const rows = await UserCompanyRepository.findByUserId(userId);
    const assignedAt = new Map(rows.map((row) => [row.entityId, row.assignedAt]));
    const tree = await loadRootTree([...assignedAt.keys()]);

    return tree.map(({ company, sucursales }) => ({
        company,
        assignedAt: assignedAt.get(Number(company.company_id)) ?? null,
        sucursales: sucursales.map((sucursal) => ({ sucursal, assignedAt: assignedAt.get(Number(sucursal.company_id)) ?? null })),
    }));
};

// Valida que las entidades existan, sean de un mismo tenant y estén dentro del alcance del actor.
const resolveEntities = async (actor: AuthenticatedUser, publicIds: string[], tenantId?: string): Promise<ResolvedAssignment> => {
    const uniqueIds = [...new Set(publicIds)];
    const entities = await CompanyRepository.findIdentitiesByPublicIds(uniqueIds);
    if (entities.length !== uniqueIds.length) throw new BadRequestError('Alguna empresa o sucursal no existe.');

    const tenant = tenantId ?? entities[0]?.tenant_id;
    if (!tenant) throw new BadRequestError('Asigna al menos una empresa o sucursal.');
    if (entities.some((entity) => entity.tenant_id !== tenant)) {
        throw new BadRequestError('Las empresas y sucursales deben pertenecer al grupo del usuario.');
    }

    const scope = await resolveEntityScope(actor, tenant);
    if (entities.some((entity) => !scope.includes(Number(entity.company_id)))) {
        throw new ForbiddenError('No puedes asignar empresas o sucursales fuera de tu alcance.');
    }

    return {
        tenantId: tenant,
        scope,
        entities: entities.map((entity) => ({ entityId: Number(entity.company_id), rootId: rootOf(entity), isBranch: entity.parent_company_id !== null })),
    };
};

/**
 * Reemplaza las asignaciones del usuario dentro del alcance del actor; las de fuera no se tocan.
 * Cada empresa raíz a la que el usuario entra por primera vez consume su cupo `maxUsers`.
 */
const syncAssignments = async (userId: number, { tenantId, scope, entities }: ResolvedAssignment, actorId: number, transaction: Transaction) => {
    const current = await UserCompanyRepository.findActiveEntityIdsByUserId(userId, transaction);
    const desired = new Set(entities.map((entity) => entity.entityId));
    const toAdd = entities.filter((entity) => !current.includes(entity.entityId));

    const currentRoots = new Set((await CompanyRepository.findPublicByIds(current)).map(rootOf));
    const newRoots = [...new Set(toAdd.map((entity) => entity.rootId))].filter((rootId) => !currentRoots.has(rootId));
    await assertCompanyUserLimits(newRoots, transaction);

    await UserCompanyRepository.removeEntities(userId, current.filter((id) => scope.includes(id) && !desired.has(id)), transaction);
    await UserCompanyRepository.assignEntities(userId, tenantId, toAdd, actorId, transaction);
};

const toRow = (actor: AuthenticatedUser, user: User): ManagedUserRow => ({
    user,
    canManage: canManage(actor, user),
    canDelete: canDelete(actor, user),
});

const toManagedRow = async (userId: number, actor: AuthenticatedUser): Promise<ManagedUserRow> => toRow(actor, await getById(userId));

export const listUsers = async (query: ListUsersQuery, actor: AuthenticatedUser) => {
    const scope = await resolveListScope(actor, query.tenantId);
    const { rows, count } = await UsersManageRepository.findAllList({ ...query, ...scope });
    return { rows: rows.map((user) => toRow(actor, user)), count };
};

export const getDetail = async (publicId: string, actor: AuthenticatedUser): Promise<UserDetail> => {
    const user = await findVisibleUser(publicId, actor);
    const companies = user.tenant_id ? await buildAssignmentTree(Number(user.user_id)) : [];
    return { ...toRow(actor, user), companies };
};

export const listCreatableRoles = async (actor: AuthenticatedUser) => {
    const roles = await RoleRepository.findAll();
    return roles.filter((role) => canCreateRole(actor, role));
};

// Empresas y sucursales que el actor puede asignar; system indica el tenant.
export const listAssignableEntities = async (actor: AuthenticatedUser, tenantId?: string): Promise<AssignableEntity[]> => {
    const tenant = hasFullCompanyAccess(actor) ? tenantId : actor.tenant_id;
    if (!tenant) throw new BadRequestError('Indica el grupo de empresas.');

    const scope = new Set(await resolveEntityScope(actor, tenant));
    const tree = await loadRootTree([...scope]);
    return tree.map(({ company, sucursales }) => ({ company, selectable: scope.has(Number(company.company_id)), sucursales }));
};

export const createUser = async ({ password, role_id, entities, ...person }: CreateUserInput, actor: AuthenticatedUser) => {
    const role = await RoleRepository.findById(role_id);
    if (!role || !canCreateRole(actor, role)) throw new ForbiddenError('No puedes crear usuarios con este rol.');

    await assertEmailAvailable(person.email);
    await assertCountryAvailable(person.country_id);
    const assignment = role.scope_level === SCOPE_LEVEL.SYSTEM ? null : await resolveEntities(actor, entities);
    const hashedPassword = await bcrypt.hash(password, 10);

    const userId = await sequelize.transaction(async (transaction) => {
        const user = await UserRepository.create({
            ...person,
            password: hashedPassword,
            date_birth: person.date_birth || null,
            role_id: role.role_id,
            tenant_id: assignment?.tenantId ?? null,
            is_enabled: true,
            user_create: actor.user_id,
            source_from: 'admin',
        }, transaction);
        const id = Number(user.user_id);

        await UserPermissionRepository.grantRoleDefaults(id, Number(role.role_id), actor.user_id, transaction);
        if (assignment) await syncAssignments(id, assignment, actor.user_id, transaction);
        return id;
    });

    return toManagedRow(userId, actor);
};

export const updateUser = async (publicId: string, { entities, ...person }: UpdateUserInput, actor: AuthenticatedUser) => {
    const user = await findManageableUser(publicId, actor);
    const userId = Number(user.user_id);

    await assertEmailAvailable(person.email, userId);
    if (Number(user.country_id) !== person.country_id) await assertCountryAvailable(person.country_id);
    const assignment = user.tenant_id && entities ? await resolveEntities(actor, entities, user.tenant_id) : null;

    await sequelize.transaction(async (transaction) => {
        await UserRepository.update(user, { ...person, date_birth: person.date_birth || null }, transaction);
        if (assignment) await syncAssignments(userId, assignment, actor.user_id, transaction);
    });

    return toManagedRow(userId, actor);
};

export const setStatus = async (publicId: string, isEnabled: boolean, actor: AuthenticatedUser) => {
    const user = await findManageableUser(publicId, actor);
    if (isSelf(actor, user)) throw new ForbiddenError('No puedes cambiar el estado de tu propio usuario.');

    await UserRepository.update(user, { is_enabled: isEnabled });
    await invalidateUserAuthCache(Number(user.user_id));
    return toManagedRow(Number(user.user_id), actor);
};

// Borrado lógico de un administrador o empleado: quita asignaciones (libera cupo) y permisos.
export const deleteUser = async (publicId: string, actor: AuthenticatedUser) => {
    const user = await findManageableUser(publicId, actor);
    if (!canDelete(actor, user)) throw new ForbiddenError('Solo se pueden eliminar administradores y empleados, nunca tu propio usuario.');

    const userId = Number(user.user_id);
    await sequelize.transaction(async (transaction) => {
        await UserCompanyRepository.removeAllByUserId(userId, transaction);
        await UserPermissionRepository.removeAllByUserId(userId, transaction);
        await UserRepository.softDelete(user, transaction);
    });
    await invalidateUserAuthCache(userId);
};
