import * as CompanyContextRepository from '../repository/companyContext.repository';
import * as SucursalConfigRepository from '../repository/sucursalConfig.repository';
import { findMembershipsByTenantId } from '../../saas/repository/saasSubscription.repository';
import { assertTenantAccess, findAccessibleEntityIds, hasFullCompanyAccess, isEntityAccessible } from '../../../shared/utils/accessScope';
import { NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { ContextSpaceRecord, CompanyContextCompanyOut, CompanyContextTreeOut } from '../interfaces/companyContext.interface';

type ContextUser = Pick<AuthenticatedUser, 'scope_level' | 'user_id' | 'tenant_id'>;

/**
 * Árbol empresa → sucursales → espacios de un tenant, con `access` por nodo. System y el dueño
 * ven el tenant completo; el resto, las empresas a las que accede (o de cuyas sucursales es parte).
 */
const buildTree = async (user: ContextUser, tenantId: string): Promise<CompanyContextTreeOut> => {
    const [accessibleIds, entities, spaces, schedules, memberships] = await Promise.all([
        findAccessibleEntityIds(user),
        CompanyContextRepository.findCompaniesByTenantId(tenantId),
        CompanyContextRepository.findSpacesByTenantId(tenantId),
        SucursalConfigRepository.findSchedulesByTenantId(tenantId),
        findMembershipsByTenantId(tenantId),
    ]);
    if (entities.length === 0) throw new NotFoundError('Empresa no encontrada.');

    const entityAccess = (id: number) => isEntityAccessible(accessibleIds, id);
    const isOwner = entities.some((entity) => Number(entity.owner_user_id) === Number(user.user_id));
    const showAll = hasFullCompanyAccess(user) || isOwner;

    const roots = entities.filter((entity) => entity.parent_company_id === null);
    const sucursales = entities.filter((entity) => entity.parent_company_id !== null);

    const schedulesBySucursal = new Map(schedules.map((config) => [Number(config.sucursal_id), config]));
    const spacesBySucursal = new Map<number, ContextSpaceRecord[]>();
    for (const space of spaces) {
        const id = Number(space.sucursal_id);
        spacesBySucursal.set(id, [...(spacesBySucursal.get(id) ?? []), space]);
    }
    const primaryByCompany = new Map(memberships.map((membership) => [Number(membership.company_id), membership.is_primary]));

    const parentsWithAccessibleChild = new Set(sucursales
        .filter((sucursal) => entityAccess(Number(sucursal.company_id)))
        .map((sucursal) => Number(sucursal.parent_company_id)));

    const companies = new Map<number, CompanyContextCompanyOut>();
    for (const root of roots) {
        const id = Number(root.company_id);
        if (!showAll && !entityAccess(id) && !parentsWithAccessibleChild.has(id)) continue;
        companies.set(id, {
            publicId: root.public_id,
            name: root.name,
            countryId: root.country?.country_id ?? null,
            access: entityAccess(id),
            isPrimary: primaryByCompany.get(id) ?? false,
            sucursales: [],
        });
    }

    for (const sucursal of sucursales) {
        const parent = companies.get(Number(sucursal.parent_company_id));
        if (!parent) continue;

        const id = Number(sucursal.company_id);
        const access = entityAccess(id);
        const schedule = schedulesBySucursal.get(id);
        parent.sucursales.push({
            publicId: sucursal.public_id,
            name: sucursal.name,
            countryId: sucursal.country?.country_id ?? null,
            address: sucursal.address ?? null,
            status: sucursal.status ?? null,
            openTime: schedule?.opening_time ?? null,
            closeTime: schedule?.closing_time ?? null,
            access,
            currency: sucursal.country ? {
                code: sucursal.country.iso_currency,
                name: sucursal.country.currency,
                symbol: sucursal.country.currency_simbol,
            } : null,
            spaces: (spacesBySucursal.get(id) ?? []).map((space) => ({ publicId: space.public_id, name: space.name, access })),
        });
    }

    return {
        tenantId,
        isOwner,
        companies: [...companies.values()],
        loadedAt: new Date().toISOString(),
    };
};

// Árbol del tenant pedido — 403 si el usuario no pertenece a él.
export const getTenantTree = async (user: ContextUser, tenantId: string): Promise<CompanyContextTreeOut> => {
    assertTenantAccess(user, tenantId);
    return buildTree(user, tenantId);
};
