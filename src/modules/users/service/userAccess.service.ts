import * as UsersManageRepository from '../repository/usersManage.repository';
import * as UserCompanyRepository from '../repository/userCompany.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import { hasFullCompanyAccess } from '../../../shared/utils/accessScope';
import { SCOPE_LEVEL, canDeleteUser, canManageUser } from '../../../shared/utils/roleHierarchy';
import { ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { User } from '../database/models';

// Empresas raíz de un tenant y sus sucursales.
const findTenantEntityIds = async (tenantId: string): Promise<number[]> => {
    const roots = await CompanyRepository.findRootIdsByTenantId(tenantId);
    return [...roots, ...await CompanyRepository.findSucursalIdsByParentIds(roots)];
};

const requireTenant = (actor: AuthenticatedUser): string => {
    if (!actor.tenant_id) throw new ForbiddenError('No perteneces a ningún grupo de empresas.');
    return actor.tenant_id;
};

export const isSelf = (actor: AuthenticatedUser, user: User): boolean => Number(user.user_id) === Number(actor.user_id);

/**
 * Entidades que alcanza el actor en un tenant: system y super_admin el tenant completo; el resto
 * sus asignaciones más las sucursales de las empresas raíz asignadas.
 */
export const resolveEntityScope = async (actor: AuthenticatedUser, tenantId: string): Promise<number[]> => {
    if (hasFullCompanyAccess(actor)) return findTenantEntityIds(tenantId);
    if (actor.tenant_id !== tenantId) return [];
    if (actor.scope_level === SCOPE_LEVEL.SUPER_ADMIN) return findTenantEntityIds(tenantId);

    const direct = await UserCompanyRepository.findActiveEntityIdsByUserId(Number(actor.user_id));
    const branches = await CompanyRepository.findSucursalIdsByParentIds(direct);
    return [...new Set([...direct, ...branches])];
};

// Filtro del listado: system todo (o el tenant pedido), super_admin su tenant, el resto los usuarios asignados a su alcance.
export const resolveListScope = async (actor: AuthenticatedUser, tenantId?: string): Promise<{ tenantId?: string; userIds?: number[] }> => {
    if (hasFullCompanyAccess(actor)) return { tenantId };

    const ownTenant = requireTenant(actor);
    if (actor.scope_level === SCOPE_LEVEL.SUPER_ADMIN) return { tenantId: ownTenant };

    const entityIds = await resolveEntityScope(actor, ownTenant);
    return { tenantId: ownTenant, userIds: await UserCompanyRepository.findUserIdsByEntityIds(entityIds) };
};

const isVisible = async (actor: AuthenticatedUser, user: User): Promise<boolean> => {
    if (hasFullCompanyAccess(actor) || isSelf(actor, user)) return true;
    if (!actor.tenant_id || user.tenant_id !== actor.tenant_id) return false;
    if (actor.scope_level === SCOPE_LEVEL.SUPER_ADMIN) return true;

    const [scope, assigned] = await Promise.all([
        resolveEntityScope(actor, actor.tenant_id),
        UserCompanyRepository.findActiveEntityIdsByUserId(Number(user.user_id)),
    ]);
    return assigned.some((id) => scope.includes(id));
};

const toTarget = (actor: AuthenticatedUser, user: User) => ({
    roleKey: user.roleRef?.key ?? null,
    scopeLevel: user.roleRef?.scope_level ?? null,
    isSelf: isSelf(actor, user),
});

export const canManage = (actor: AuthenticatedUser, user: User): boolean => canManageUser(actor, toTarget(actor, user));

export const canDelete = (actor: AuthenticatedUser, user: User): boolean => canDeleteUser(actor, toTarget(actor, user));

// Usuario con país, rol y creador; 404 si está fuera del alcance del actor.
export const findVisibleUser = async (publicId: string, actor: AuthenticatedUser): Promise<User> => {
    const user = await UsersManageRepository.findByPublicIdWithCreator(publicId);
    if (!user || !await isVisible(actor, user)) throw new NotFoundError('Usuario no encontrado');
    return user;
};

// Usuario visible que además el actor puede gestionar por su rol.
export const findManageableUser = async (publicId: string, actor: AuthenticatedUser): Promise<User> => {
    const user = await findVisibleUser(publicId, actor);
    if (!canManage(actor, user)) throw new ForbiddenError('No puedes gestionar a este usuario.');
    return user;
};
