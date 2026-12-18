import { Company, Space } from '../database/models';
import type { ContextCompanyRecord, ContextSpaceRecord } from '../interfaces/companyContext.interface';

const COMPANY_ATTRIBUTES = ['company_id', 'parent_company_id', 'owner_user_id', 'public_id', 'name', 'address', 'country_id', 'status'];
const COUNTRY_ATTRIBUTES = ['country_id', 'iso_currency', 'currency', 'currency_simbol'];

// Empresas y sucursales de un tenant con el país (moneda) de cada una.
export const findCompaniesByTenantId = async (tenantId: string): Promise<ContextCompanyRecord[]> => {
    return Company.findAll({
        where: { tenant_id: tenantId },
        attributes: COMPANY_ATTRIBUTES,
        include: [{ association: 'country', attributes: COUNTRY_ATTRIBUTES }],
        order: [['name', 'ASC'], ['public_id', 'ASC']],
    });
};

export const findSpacesByTenantId = async (tenantId: string): Promise<ContextSpaceRecord[]> => {
    return Space.findAll({
        where: { tenant_id: tenantId },
        attributes: ['sucursal_id', 'public_id', 'name'],
        order: [['name', 'ASC'], ['public_id', 'ASC']],
    });
};
