import type { Company } from '../database/models';
import type { CompanyTree } from '../interfaces/company.interface';
import type { Ubigeo } from '../../system/database/models';
import type { CompanyPlanSummary } from '../../saas/interfaces/plan.interface';
import type { CompanyDeletionScope } from '../service/companyDeletion.service';

// Arma "Distrito, Provincia, Departamento" a partir de un ubigeo con su cadena de padres ya
// incluida (parent → parent) — reusado para el de la empresa y el de cada sucursal en la grilla.
const formatUbigeo = (ubigeo?: Ubigeo): string | null => {
    if (!ubigeo) return null;
    const province = ubigeo.parent ?? null;
    const department = province?.parent ?? null;
    return [ubigeo.name, province?.name, department?.name].filter(Boolean).join(', ');
};

/**
 * Objeto de respuesta para frontend para el listado de empresas, incluiye datos basicos
 */
export const toCompanyListDto = (company: Company, plan: CompanyPlanSummary | null = null) => {
    const owner = company.owner ?? null;

    return {
        publicId: company.public_id,
        tenantId: company.tenant_id,
        name: company.name,
        document: company.document,
        phoneCell: company.phone_cell,
        isEnabled: company.is_enabled,
        country: company.country ? { 
            name: company.country.country,
            flagUrl: company.country.flag_url,
            phoneCode: company.country.phone_code
        } : null,
        owner: owner ? {
            firstName: owner.first_name,
            lastName: owner.last_name,
            email: owner.email,
        } : null,
        plan: plan ? {
            name: plan.planName,
            code: plan.planCode,
            status: plan.status,
        } : null,
        createdAt: company.created_at,
    };
};

/**
 * Detalle de una empresa (página de "Ver empresa")
 */
export const toCompanyDetailDto = (company: Company) => {
    const district = company.ubigeo ?? null;
    const province = district?.parent ?? null;
    const department = province?.parent ?? null;

    return {
        publicId: company.public_id,
        tenantId: company.tenant_id,
        name: company.name,
        document: company.document,
        address: company.address,
        phoneCell: company.phone_cell,
        phone: company.phone,
        isEnabled: company.is_enabled,
        country: company.country ? { id: company.country.country_id, name: company.country.country, flagUrl: company.country.flag_url, phoneCode: company.country.phone_code } : null,
        ubigeo: district ? {
            id: district.ubigeo_id,
            district: district.name,
            province: province?.name ?? null,
            provinceId: province?.ubigeo_id ?? null,
            department: department?.name ?? null,
            departmentId: department?.ubigeo_id ?? null,
            formatted: formatUbigeo(district)!,
        } : null,
        owner: company.owner ? {
            publicId: company.owner.public_id,
            firstName: company.owner.first_name,
            lastName: company.owner.last_name,
            email: company.owner.email,
            phone: company.owner.phone,
            documentType: company.owner.document_type,
            documentNumber: company.owner.document_number,
            country: company.owner.country ? {
                name: company.owner.country.country,
                flagUrl: company.owner.country.flag_url,
                phoneCode: company.owner.country.phone_code,
            } : null,
        } : null,
        createdAt: company.created_at,
    };
};

// TIME devuelve 'HH:mm:ss'; el contrato expone 'HH:mm'. El cierre a medianoche
// ('00:00' o '24:00') se normaliza a '24:00', igual que en la config y los horarios.
const toShortTime = (value: string): string => value.slice(0, 5);
const normalizeClosingTime = (value: string): string => (toShortTime(value) === '00:00' ? '24:00' : toShortTime(value));

/**
 * Árbol para los selectores del calendario de reservas — `publicId` y `name`
 * en los tres niveles (empresa, sucursal y espacio) más la ventana operativa
 * de la sucursal; nunca ids internos ni tenant.
 */
export const toCompanyTreeDto = (tree: CompanyTree) => ({
    company: {
        publicId: tree.company.public_id,
        name: tree.company.name,
    },
    branches: tree.branches.map(({ branch, spaces, configuration }) => ({
        publicId: branch.public_id,
        name: branch.name,
        openingTime: configuration ? toShortTime(configuration.opening_time) : null,
        closingTime: configuration ? normalizeClosingTime(configuration.closing_time) : null,
        spaces: spaces.map((space) => ({
            publicId: space.public_id,
            name: space.name,
        })),
    })),
});

// Lo que se elimina con la empresa: otras empresas del grupo, sucursales, usuarios, plan y reservas que lo impiden.
export const toCompanyDeletionPreviewDto = ({ company, isTenant, entities, userIds, subscription, activeBookings }: CompanyDeletionScope) => ({
    companyName: company.name,
    isTenant,
    companies: entities.filter((entity) => entity.parent_company_id === null && entity.company_id !== company.company_id).map((entity) => entity.name),
    branches: entities.filter((entity) => entity.parent_company_id !== null).map((entity) => entity.name),
    users: userIds.length,
    planName: isTenant ? subscription?.plan?.name ?? null : null,
    activeBookings,
});
