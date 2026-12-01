import bcrypt from 'bcryptjs';
import { idPublicId } from '../../../shared/utils/ids';
import sequelize from '../../../config/db';
import * as UserRepository from '../repository/user.repository';
import * as UserCompanyRepository from '../repository/userCompany.repository';
import * as UserPermissionRepository from '../repository/userPermission.repository';
import * as RoleRepository from '../../system/repository/role.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import * as PlanLimitsService from '../../saas/service/planLimits.service';
import { applyProfileChanges, assertCountryAvailable } from './user.service';
import { canAssignRole, isAssignableScope, isBranchScope, isManagedRole } from '../../../shared/utils/roleHierarchy';
import { hasFullCompanyAccess, findAccessibleEntityIds, isEntityAccessible } from '../../../shared/utils/accessScope';
import { invalidateUserAuthCache } from '../../../shared/utils/authorizationCache';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { Role } from '../../system/database/models';
import type { User } from '../database/models';
import type { ManagedAssignment } from '../dto/userManage.dto';
import type { AssignmentInput, ListUsersQuery, CreateManagedUserInput, UpdateManagedUserInput } from '../interfaces/userManage.interface';

// Asignación a una empresa raíz o a una sucursal.
interface EntityAssignment {
    entity_id: number;
    kind: 'company' | 'sucursal';
    tenant_id: string;
}

// ── Reglas ──────────────────────────────────────────────────────────────────────────────────

const resolveRole = async (key: string): Promise<Role> => {
    if (!isManagedRole(key)) throw new NotFoundError('Recurso no encontrado');
    const role = await RoleRepository.findByKey(key);
    if (!role) throw new ValidationError(`El rol "${key}" no existe`);
    return role;
};

/**
 * Empresas y sucursales a asignar (por public_id): deben existir, ser de un mismo tenant — el del
 * usuario, si ya lo tiene — y estar dentro de `scope` (undefined = sin restricción, system).
 */
const resolveAssignments = async (input: AssignmentInput, scope: number[] | undefined, tenantId?: string | null): Promise<EntityAssignment[]> => {
    const companyIds = input.companies ?? [];
    const sucursalIds = input.sucursales ?? [];
    const entities = await CompanyRepository.findAssignableByPublicIds([...companyIds, ...sucursalIds]);
    const byPublicId = new Map(entities.map((entity) => [entity.public_id, entity]));

    const pick = (publicIds: string[], kind: EntityAssignment['kind'], message: string): EntityAssignment[] => publicIds.map((publicId) => {
        const entity = byPublicId.get(publicId);
        if (!entity || (entity.parent_company_id !== null) !== (kind === 'sucursal')) throw new BadRequestError(message);
        return { entity_id: Number(entity.company_id), kind, tenant_id: entity.tenant_id };
    });

    const assignments = [
        ...pick(companyIds, 'company', 'Alguna de las empresas seleccionadas no existe.'),
        ...pick(sucursalIds, 'sucursal', 'Alguna de las sucursales seleccionadas no existe.'),
    ];
    const tenants = new Set([...assignments.map((assignment) => assignment.tenant_id), ...(tenantId ? [tenantId] : [])]);
    if (tenants.size > 1) throw new BadRequestError('Las empresas y sucursales asignadas deben pertenecer al grupo del usuario.');
    if (assignments.some((assignment) => !isEntityAccessible(scope, assignment.entity_id))) {
        throw new ForbiddenError('No tenés acceso a alguna de las empresas o sucursales seleccionadas');
    }
    return assignments;
};

// Filas de user_company / user_sucursal para `userId`.
const toAssignmentRows = (userId: number, assignments: EntityAssignment[], createdBy: number) => {
    const row = (assignment: EntityAssignment) => ({ user_id: userId, tenant_id: assignment.tenant_id, created_by: createdBy });
    return {
        companies: assignments.filter((a) => a.kind === 'company').map((a) => ({ ...row(a), company_id: a.entity_id })),
        sucursales: assignments.filter((a) => a.kind === 'sucursal').map((a) => ({ ...row(a), sucursal_id: a.entity_id })),
    };
};

// Alcance sobre un usuario existente — de su mismo tenant; un cliente, por las empresas (y sus
// sucursales) de quien lo registró.
const assertTargetInScope = async (user: AuthenticatedUser, role: Role, target: User) => {
    if (hasFullCompanyAccess(user)) return;

    if (role.scope_level !== null) {
        if (!user.tenant_id || target.tenant_id !== user.tenant_id) throw new ForbiddenError('No tenés acceso a este usuario');
        return;
    }

    const creatorIds = target.user_create ? await UserCompanyRepository.findActiveEntityIdsByUserId(Number(target.user_create)) : [];
    const creatorSucursalIds = await CompanyRepository.findSucursalIdsByParentIds(creatorIds);
    const accessibleIds = await findAccessibleEntityIds(user);
    if (![...creatorIds, ...creatorSucursalIds].some((companyId) => isEntityAccessible(accessibleIds, companyId))) {
        throw new ForbiddenError('No tenés acceso a este usuario');
    }
};

// Usuario objetivo de una lectura/edición — su rol actual debe ser el de la ruta, y el usuario
// autenticado debe poder gestionar ese rol dentro de su alcance. Lookup por public_id.
const loadTarget = async (user: AuthenticatedUser, role: Role, publicId: string) => {
    const target = await UserRepository.findByPublicId(publicId);
    if (!target || target.roleRef?.key !== role.key) throw new NotFoundError('Usuario no encontrado');
    if (!canAssignRole(user, role)) throw new ForbiddenError('No tenés permisos para gestionar este usuario');

    if (await CompanyRepository.isTenantOwner(Number(target.user_id)) && !hasFullCompanyAccess(user) && user.user_id !== Number(target.user_id)) {
        throw new ForbiddenError('Solo el dueño o system puede gestionar la cuenta del dueño.');
    }
    await assertTargetInScope(user, role, target);
    return target;
};

// Asignaciones de un usuario visibles para quien consulta — empresa o sucursal, con public_id y nombre.
const loadAssignments = async (user: AuthenticatedUser, userId: number): Promise<ManagedAssignment[]> => {
    const accessibleIds = await findAccessibleEntityIds(user);
    const entityIds = (await UserCompanyRepository.findActiveEntityIdsByUserId(userId))
        .filter((entityId) => isEntityAccessible(accessibleIds, entityId));
    if (entityIds.length === 0) return [];

    const entities = await CompanyRepository.findPublicByIds(entityIds);
    return entities.map((entity) => ({
        publicId: entity.public_id,
        name: entity.name,
        kind: entity.parent_company_id === null ? 'company' : 'sucursal',
    }));
};

// ── Operaciones ─────────────────────────────────────────────────────────────────────────────

// System ve el catálogo global; los demás, los usuarios de su tenant.
export const list = async (query: ListUsersQuery, user: AuthenticatedUser) => {
    const search = query.search?.trim() || undefined;
    const role = query.role?.trim() || undefined;
    if (!hasFullCompanyAccess(user) && !user.tenant_id) throw new ForbiddenError('No pertenecés a ningún grupo de empresas');

    return UserRepository.findAll(query, {
        search, role, countryId: query.countryId,
        tenantId: hasFullCompanyAccess(user) ? undefined : user.tenant_id!,
    });
};

export const getById = async (roleParam: string, publicId: string, user: AuthenticatedUser) => {
    const role = await resolveRole(roleParam);
    const target = await loadTarget(user, role, publicId);

    return { user: target, assignments: await loadAssignments(user, Number(target.user_id)) };
};

/**
 * Alta de un usuario con el rol de la ruta: User (su tenant sale de las asignaciones o de quien lo
 * crea, contando contra el cupo del plan) + asignaciones dentro del alcance + permisos de la plantilla del rol.
 */
export const create = async (roleParam: string, data: CreateManagedUserInput, user: AuthenticatedUser) => {
    const role = await resolveRole(roleParam);
    if (!canAssignRole(user, role)) throw new ForbiddenError('No tenés permisos para registrar este usuario');

    const email = data.email?.trim() || null;
    if (email && await UserRepository.findByEmail(email)) {
        throw new ConflictError('Ya existe un usuario registrado con este correo electrónico.');
    }

    await assertCountryAvailable(data.country_id!);

    const assignable = isAssignableScope(role.scope_level);
    const assignments = assignable ? await resolveAssignments(data, await findAccessibleEntityIds(user), user.tenant_id) : [];
    const tenantId = assignable ? assignments[0]?.tenant_id ?? user.tenant_id ?? null : null;
    if (assignable && !tenantId) throw new ValidationError('Asigná al menos una empresa o sucursal para definir a qué grupo pertenece');

    const hashedPassword = data.password ? await bcrypt.hash(data.password, 10) : null;

    const newUserPublicId = await sequelize.transaction(async (transaction) => {
        if (tenantId) await PlanLimitsService.assertTenantUserLimit(tenantId, transaction);
        const newUser = await UserRepository.create({
            first_name: data.first_name!,
            last_name: data.last_name!,
            email,
            password: hashedPassword,
            social_id: null,
            social_provider: null,
            role_id: role.role_id,
            tenant_id: tenantId,
            public_id: idPublicId(),
            is_enabled: true,
            country_id: data.country_id!,
            date_birth: data.date_birth || null,
            gender: null,
            document_type: data.document_type ?? null,
            document_number: data.document_number || null,
            phone: data.phone || null,
            ubigeo_id: null,
            preferences: null,
            default_payment_type_id: null,
            user_create: user.user_id,
        }, transaction);

        const newUserId = Number(newUser.user_id);
        await UserCompanyRepository.replaceAssignments(newUserId, toAssignmentRows(newUserId, assignments, user.user_id), undefined, transaction);
        await UserPermissionRepository.grantRoleDefaults(newUserId, Number(role.role_id), user.user_id, transaction);

        return newUser.public_id;
    });

    return getById(role.key, newUserPublicId, user);
};

/**
 * Edición de un usuario con el rol de la ruta (su rol actual) — nunca contraseña. El rol solo cambia
 * entre administrador y empleado; `companies` + `sucursales` reemplazan sus asignaciones dentro del
 * alcance de quien edita. Los permisos no se tocan.
 */
export const update = async (roleParam: string, publicId: string, data: UpdateManagedUserInput, user: AuthenticatedUser) => {
    const role = await resolveRole(roleParam);
    const target = await loadTarget(user, role, publicId);
    const { role: nextRoleKey, companies, sucursales, ...profile } = data;

    let nextRole = role;
    if (nextRoleKey !== undefined && nextRoleKey !== role.key) {
        nextRole = await resolveRole(nextRoleKey);
        if (!isBranchScope(role.scope_level) || !isBranchScope(nextRole.scope_level)) {
            throw new ValidationError('Solo se puede cambiar el rol entre administrador y empleado');
        }
        if (!canAssignRole(user, nextRole)) throw new ForbiddenError('No tenés permisos para asignar este rol');
    }

    const targetId = Number(target.user_id);
    const changesAssignments = companies !== undefined && isAssignableScope(role.scope_level);
    const scope = changesAssignments ? await findAccessibleEntityIds(user) : undefined;
    const assignments = changesAssignments ? await resolveAssignments({ companies, sucursales }, scope, target.tenant_id) : null;
    const roleChanged = nextRole.role_id !== role.role_id;

    await sequelize.transaction(async (transaction) => {
        const lockedTarget = await UserRepository.lockById(targetId, transaction);
        if (!lockedTarget) throw new NotFoundError('Usuario no encontrado');
        await applyProfileChanges(lockedTarget, roleChanged ? { ...profile, role_id: nextRole.role_id } : profile, transaction);
        if (assignments) {
            await UserCompanyRepository.replaceAssignments(targetId, toAssignmentRows(targetId, assignments, user.user_id), scope, transaction);
        }
    });

    if (assignments || roleChanged || profile.is_enabled !== undefined) {
        await invalidateUserAuthCache(targetId);
    }

    return getById(nextRole.key, target.public_id, user);
};

/**
 * Reasignación del dueño del tenant sobre sí mismo: puede ponerse en cualquier empresa o sucursal
 * de su tenant, o quitarse de todas. Reemplaza todas sus asignaciones.
 */
export const updateOwnAssignments = async (input: Required<AssignmentInput>, user: AuthenticatedUser) => {
    const userId = Number(user.user_id);
    if (!await CompanyRepository.isTenantOwner(userId)) throw new ForbiddenError('Solo el dueño de la empresa puede reasignarse.');

    const assignments = await resolveAssignments(input, undefined, user.tenant_id);

    await sequelize.transaction((transaction) =>
        UserCompanyRepository.replaceAssignments(userId, toAssignmentRows(userId, assignments, userId), undefined, transaction));
    await invalidateUserAuthCache(userId);

    return loadAssignments(user, userId);
};
