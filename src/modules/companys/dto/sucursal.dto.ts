import type { Company } from '../database/models';
import { toCurrencyDto } from './currency.dto';
import type { SetupGuideRecord } from '../interfaces/sucursal.interface';

/**
 * Forma de una sucursal para el frontend — `public_id` y `tenantId` (nunca `company_id`). País y ubigeo con sus ids de catálogo (para precargar el form) además
 * del nombre formateado. `companyPublicId` es el `public_id` de la empresa padre
 * (`parentCompany`), para el link "volver a la empresa". `spaces` trae nombre,
 * deporte y estado de cada espacio de la sede.
 */
export const toSucursalDto = (sucursal: Company) => {
    const district = sucursal.ubigeo ?? null;
    const province = district?.parent ?? null;
    const department = province?.parent ?? null;

    return {
        publicId: sucursal.public_id,
        tenantId: sucursal.tenant_id,
        companyPublicId: sucursal.parentCompany?.public_id ?? null,
        companyName: sucursal.parentCompany?.name ?? null,
        name: sucursal.name,
        address: sucursal.address,
        phoneCell: sucursal.phone_cell,
        phone: sucursal.phone,
        latitude: sucursal.latitude,
        longitude: sucursal.longitude,
        description: sucursal.description,
        website: sucursal.website,
        status: sucursal.status,
        country: sucursal.country ? { 
            id: sucursal.country.country_id,
            name: sucursal.country.country,
            flagUrl: sucursal.country.flag_url,
            phoneCode: sucursal.country.phone_code
        } : null,
        currency: toCurrencyDto(sucursal.country),
        ubigeo: district ? {
            id: district.ubigeo_id,
            district: district.name,
            province: province?.name ?? null,
            provinceId: province?.ubigeo_id ?? null,
            department: department?.name ?? null,
            departmentId: department?.ubigeo_id ?? null,
            formatted: [district.name, province?.name, department?.name].filter(Boolean).join(', '),
        } : null,
        createdAt: sucursal.created_at,
    };
};

export const toCompanyBranchesDto = (branches: Company[]) => branches.map((s) => ({
    publicId: s.public_id,
    name: s.name,
    address: s.address,
    countryId: s.country_id,
    ubigeo: s.ubigeo ? [s.ubigeo.name, s.ubigeo.parent?.name, s.ubigeo.parent?.parent?.name].filter(Boolean).join(', ') : null,
    status: s.status,
}));

export const toSetupGuideDto = (record: SetupGuideRecord) => ({
    operation: record.operation,
    socials: record.socials,
    space: record.space,
    businessHour: record.business_hour,
    paymentManual: record.payment_manual,
    paymentMercadoPago: record.payment_mercado_pago,
});
