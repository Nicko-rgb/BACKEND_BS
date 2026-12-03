import * as UserRepository from '../repository/user.repository';
import * as UserCompanyRepository from '../repository/userCompany.repository';
import * as CompanyRepository from '../../companys/repository/company.repository';
import * as CountryRepository from '../../system/repository/country.repository';
import { assertEntityAccess, findAccessibleEntityIds } from '../../../shared/utils/accessScope';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import { BadRequestError, NotFoundError } from '../../../shared/errors/CustomErrors';

export const listByCompany = async (companyPublicId: string, actor: AuthenticatedUser) => {
    const company = await CompanyRepository.findRootIdentityByPublicId(companyPublicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');
    await assertEntityAccess(actor, Number(company.company_id));
    const accessibleIds = await findAccessibleEntityIds(actor);
    company.subsidiaries = await CompanyRepository.findBranchIdentitiesByParentId(Number(company.company_id), accessibleIds);
    const ids = [Number(company.company_id), ...company.subsidiaries.map((branch) => Number(branch.company_id))];
    const [users, assignments] = await Promise.all([
        UserRepository.findByTenantId(company.tenant_id),
        UserCompanyRepository.findByEntityIds(ids),
    ]);
    return { company, users, assignments };
};

// Usuario con su país y su rol.
export const getById = async (id: number) => {
    const user = await UserRepository.findById(id);
    if (!user) throw new NotFoundError('Usuario no encontrado');
    return user;
};

// País existente y habilitado.
export const assertCountryAvailable = async (countryId: number) => {
    const country = await CountryRepository.findById(countryId);
    if (!country) throw new BadRequestError('El país seleccionado no existe.');
    if (!country.is_active) throw new BadRequestError('El país seleccionado no está disponible actualmente.');
};
