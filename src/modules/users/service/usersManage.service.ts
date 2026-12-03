
import bcrypt from 'bcryptjs';
import sequelize from '../../../config/db';
import * as UsersManageRepository from '../repository/usersManage.repository';
import * as UserRepository from '../repository/user.repository';
import * as UserPermissionRepository from '../repository/userPermission.repository';
import * as RoleRepository from '../../system/repository/role.repository';
import * as UserCompanyRepository from '../repository/userCompany.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { assertCountryAvailable, getById } from './user.service';
import { canAssignRole, canManageScope } from '../../../shared/utils/roleHierarchy';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { CreateSystemUserInput, ListUsersQuery, UpdateUserInput, UserTree, UserTreeCompany } from '../interfaces/usersManage.interface';

export const listAllUsers = async (query: ListUsersQuery) => {
    return UsersManageRepository.findAllList(query);
}

// Alta de un usuario system, sin tenant, con los permisos de la plantilla del rol.
export const createSystemUser = async (data: CreateSystemUserInput, actor: AuthenticatedUser) => {
    const role = await RoleRepository.findByKey('system');
    if (!role?.is_active) throw new BadRequestError('El rol system no está configurado o activo.');
    if (!canAssignRole(actor, role)) throw new ForbiddenError('Solo un usuario system puede crear otro usuario system.');

    if (await UserRepository.findByEmail(data.email)) {
        throw new ConflictError('Ya existe un usuario registrado con este correo electrónico.');
    }
    await assertCountryAvailable(data.country_id);

    const password = await bcrypt.hash(data.password, 10);

    const userId = await sequelize.transaction(async (transaction) => {
        const user = await UserRepository.create({
            ...data,
            password,
            date_birth: data.date_birth || null,
            role_id: role.role_id,
            tenant_id: null,
            is_enabled: true,
            user_create: actor.user_id,
            source_from: 'admin',
        }, transaction);
        await UserPermissionRepository.grantRoleDefaults(Number(user.user_id), Number(role.role_id), actor.user_id, transaction);
        return Number(user.user_id);
    });

    return getById(userId);
};

/**
 * Arma el árbol empresa → sucursales desde las asignaciones del usuario. La empresa padre
 * de una sucursal asignada se incluye aunque el usuario no tenga fila en ella.
 */
const buildAssignmentTree = async (userId: number): Promise<UserTreeCompany[]> => {
    const rows = await UserCompanyRepository.findByUserId(userId);
    const assignedAt = new Map(rows.map((row) => [row.entityId, row.assignedAt]));

    const assigned = await CompanyRepository.findLocationsByIds([...assignedAt.keys()]);
    const missingParentIds = assigned
        .map((entity) => Number(entity.parent_company_id))
        .filter((id) => id && !assignedAt.has(id));
    const parents = await CompanyRepository.findLocationsByIds([...new Set(missingParentIds)]);
    const entities = [...assigned, ...parents];

    return entities
        .filter((entity) => !entity.parent_company_id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((company) => ({
            company,
            assignedAt: assignedAt.get(Number(company.company_id)) ?? null,
            sucursales: entities
                .filter((entity) => Number(entity.parent_company_id) === Number(company.company_id))
                .map((sucursal) => ({ sucursal, assignedAt: assignedAt.get(Number(sucursal.company_id)) ?? null })),
        }));
};

export const getUserTree = async (publicId: string): Promise<UserTree> => {
    const user = await UsersManageRepository.findByPublicIdWithCreator(publicId);
    if (!user) throw new NotFoundError('Usuario no encontrado');

    const companies = user.tenant_id ? await buildAssignmentTree(Number(user.user_id)) : [];
    return { user, companies };
};

export const updateUser = async (publicId: string, data: UpdateUserInput, actor: AuthenticatedUser) => {
    const user = await UsersManageRepository.findByPublicIdWithCreator(publicId);
    if (!user) throw new NotFoundError('Usuario no encontrado');
    if (!canManageScope(actor.scope_level, user.roleRef!.scope_level)) {
        throw new ForbiddenError('No puedes editar un usuario de un rol superior al tuyo.');
    }

    const sameEmail = await UserRepository.findByEmail(data.email);
    if (sameEmail && Number(sameEmail.user_id) !== Number(user.user_id)) {
        throw new ConflictError('Ya existe un usuario registrado con este correo electrónico.');
    }
    if (Number(user.country_id) !== data.country_id) await assertCountryAvailable(data.country_id);

    await UserRepository.update(user, { ...data, date_birth: data.date_birth || null });
    return getById(Number(user.user_id));
};
