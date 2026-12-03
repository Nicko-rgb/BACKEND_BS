
import type { User } from '../database/models';
import type { Company } from '../../companys/database/models';
import type { UserTree } from '../interfaces/usersManage.interface';
import type { Ubigeo } from '../../system/database/models';

export const toUserListDto = (user: User) => ({
    publicId: user.public_id,
    firstName: user.first_name,
    lastName: user.last_name,
    email: user.email,
    phone: user.phone ?? null,
    documentType: user.document_type ?? null,
    documentNumber: user.document_number ?? null,
    role: user.roleRef?.key ?? null,
    isTenant: user.tenant_id ? true : false,
    isEnabled: user.is_enabled,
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

export const toUserTreeDto = ({ user, companies }: UserTree) => ({
    ...toUserListDto(user),
    dateBirth: user.date_birth ?? null,
    createdAt: user.created_at,
    createdBy: user.creator ? {
        publicId: user.creator.public_id,
        firstName: user.creator.first_name,
        lastName: user.creator.last_name,
        email: user.creator.email,
    } : null,
    companies: companies.map(({ company, assignedAt, sucursales }) => ({
        ...toAssignmentDto(company, assignedAt),
        sucursales: sucursales.map((item) => toAssignmentDto(item.sucursal, item.assignedAt)),
    })),
});
