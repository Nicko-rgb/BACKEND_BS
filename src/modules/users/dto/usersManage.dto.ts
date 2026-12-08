import type { Company } from '../../companys/database/models';
import type { Role, Ubigeo } from '../../system/database/models';
import type { AssignableEntity, ManagedUserRow, UserDetail } from '../interfaces/usersManage.interface';

export const toUserListDto = ({ user, canManage, canDelete }: ManagedUserRow) => ({
    publicId: user.public_id,
    firstName: user.first_name,
    lastName: user.last_name,
    email: user.email,
    phone: user.phone ?? null,
    documentType: user.document_type ?? null,
    documentNumber: user.document_number ?? null,
    role: user.roleRef?.key ?? null,
    roleLabel: user.roleRef?.label ?? null,
    roleScopeLevel: user.roleRef?.scope_level ?? null,
    tenantId: user.tenant_id ?? null,
    isEnabled: user.is_enabled,
    canManage,
    canDelete,
    country: user.country ? {
        id: Number(user.country.country_id),
        name: user.country.country,
        flagUrl: user.country.flag_url,
        phoneCode: user.country.phone_code,
    } : null,
});

// "Distrito, Provincia, Departamento" de un ubigeo con sus padres incluidos.
const formatUbigeo = (ubigeo?: Ubigeo): string | null => ubigeo
    ? [ubigeo.name, ubigeo.parent?.name, ubigeo.parent?.parent?.name].filter(Boolean).join(', ')
    : null;

const toAssignmentDto = (entity: Company, assignedAt: Date | null) => ({
    publicId: entity.public_id,
    name: entity.name,
    address: entity.address,
    countryId: Number(entity.country_id),
    ubigeo: formatUbigeo(entity.ubigeo),
    assigned: assignedAt !== null,
    assignedAt,
});

export const toUserDetailDto = ({ companies, ...row }: UserDetail) => ({
    ...toUserListDto(row),
    dateBirth: row.user.date_birth ?? null,
    createdAt: row.user.created_at,
    createdBy: row.user.creator ? {
        publicId: row.user.creator.public_id,
        firstName: row.user.creator.first_name,
        lastName: row.user.creator.last_name,
        email: row.user.creator.email,
    } : null,
    companies: companies.map(({ company, assignedAt, sucursales }) => ({
        ...toAssignmentDto(company, assignedAt),
        sucursales: sucursales.map((item) => toAssignmentDto(item.sucursal, item.assignedAt)),
    })),
});

export const toCreatableRoleDto = (role: Role) => ({
    id: Number(role.role_id),
    key: role.key,
    label: role.label,
    scopeLevel: role.scope_level,
});

export const toAssignableEntityDto = ({ company, selectable, sucursales }: AssignableEntity) => ({
    publicId: company.public_id,
    name: company.name,
    selectable,
    sucursales: sucursales.map((sucursal) => ({ publicId: sucursal.public_id, name: sucursal.name })),
});
