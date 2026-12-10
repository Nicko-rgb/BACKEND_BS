import sequelize from '../../../config/db';
import { idPublicId } from '../../../shared/utils/ids';
import type { InferAttributes } from 'sequelize';
import * as CompanyRepository from '../repository/company.repository';
import * as CountryRepository from '../../system/repository/country.repository';
import * as PlanLimitsService from '../../saas/service/planLimits.service';
import * as UserCompanyRepository from '../../users/repository/userCompany.repository';
import * as SetupGuideRepository from '../repository/setupGuide.repository';
import { resolveSucursalForUser } from './entityResolver.service';
import { assertEntityAccess, findAccessibleEntityIds } from '../../../shared/utils/accessScope';
import { BadRequestError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { Company } from '../database/models';
import type { RegisterSucursalInput, UpdateSucursalInput, SucursalStatusInput } from '../interfaces/sucursal.interface';

export const listByCompany = async (companyPublicId: string, user: AuthenticatedUser) => {
    const company = await CompanyRepository.findRootIdentityByPublicId(companyPublicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');
    await assertEntityAccess(user, Number(company.company_id));
    const accessibleIds = await findAccessibleEntityIds(user);
    return CompanyRepository.findBranchesByParentId(Number(company.company_id), accessibleIds);
};

/**
 * Alta de una sucursal bajo una empresa existente — hereda `document` (mismo RUC) y
 * `tenant_id` de la empresa padre (el tenant se duplica, identifica al grupo), pero genera
 * su propio `public_id` único (lo único expuesto en URLs). Arranca en `status: 'ACTIVE'` y
 * `is_enabled: null` (esa columna es exclusiva de empresa principal). Antes de crearla valida
 * que la empresa no haya alcanzado el límite de sucursales de su plan (ver
 * saas/service/planLimits.service.ts::assertPlanLimit).
 */
export const register = async (companyPublicId: string, data: RegisterSucursalInput, user: AuthenticatedUser) => {
    const parent = await CompanyRepository.findByPublicId(companyPublicId);
    if (!parent) throw new NotFoundError('Empresa de sucursal no encontrada');

    await assertEntityAccess(user, Number(parent.company_id));

    const country = await CountryRepository.findById(data.country_id);
    if (!country) throw new BadRequestError('El país seleccionado no existe.');
    if (!country.is_active) throw new BadRequestError('El país seleccionado no está disponible actualmente.');

    const sucursal = await sequelize.transaction(async (transaction) => {
        await PlanLimitsService.lockCompanies([parent.company_id], transaction);
        const currentSucursales = await CompanyRepository.countSucursalesByParentId(parent.company_id, transaction);
        await PlanLimitsService.assertPlanLimit(parent.company_id, 'maxSubsidiaries', currentSucursales, transaction);

        const publicId = idPublicId();

        const created = await CompanyRepository.create({
            name: data.name,
            address: data.address,
            document: parent.document,
            phone_cell: data.phone_cell,
            phone: data.phone || null,
            website: data.website || null,
            country_id: data.country_id,
            ubigeo_id: data.ubigeo_id,
            tenant_id: parent.tenant_id,
            public_id: publicId,
            parent_company_id: parent.company_id,
            status: 'ACTIVE',
            postal_code: null,
            latitude: data.latitude != null ? String(data.latitude) : null,
            longitude: data.longitude != null ? String(data.longitude) : null,
            description: data.description || null,
            is_enabled: null,
            user_create: user.user_id,
            user_update: null,
        }, transaction);

        // Auto-grant del dueño del tenant a la sucursal recién creada. Quitar su
        // acceso después es una revocación manual (borrar la fila en user_sucursal).
        const ownerUserId = await CompanyRepository.findOwnerUserIdByTenantId(parent.tenant_id, transaction);
        if (ownerUserId != null) {
            await UserCompanyRepository.createSucursal({
                user_id: ownerUserId,
                sucursal_id: Number(created.company_id),
                tenant_id: parent.tenant_id,
                created_by: user.user_id,
            }, transaction);
        }

        return created;
    });

    return CompanyRepository.findSucursalByPublicId(sucursal.public_id) as Promise<Company>;
};

export const getByPublicId = async (publicId: string, user: AuthenticatedUser) => {
    return resolveSucursalForUser(publicId, user);
};

// Qué tiene cargado la sucursal para publicarse en el portal de reservas, calculado en el momento.
export const getSetupGuide = async (publicId: string, user: AuthenticatedUser) => {
    const sucursal = await resolveSucursalForUser(publicId, user);
    return SetupGuideRepository.findBySucursalId(sucursal.company_id);
};

export const updateByPublicId = async (publicId: string, data: UpdateSucursalInput, user: AuthenticatedUser) => {
    const sucursal = await resolveSucursalForUser(publicId, user);

    if (data.country_id !== undefined) {
        const country = await CountryRepository.findById(data.country_id);
        if (!country) throw new BadRequestError('El país seleccionado no existe.');
        if (!country.is_active) throw new BadRequestError('El país seleccionado no está disponible actualmente.');
    }

    const updateFields: Partial<InferAttributes<Company>> = { user_update: user.user_id };
    if (data.name !== undefined) updateFields.name = data.name;
    if (data.address !== undefined) updateFields.address = data.address;
    if (data.country_id !== undefined) updateFields.country_id = data.country_id;
    if (data.ubigeo_id !== undefined) updateFields.ubigeo_id = data.ubigeo_id;
    if (data.phone_cell !== undefined) updateFields.phone_cell = data.phone_cell;
    if (data.phone !== undefined) updateFields.phone = data.phone;
    if (data.latitude !== undefined) updateFields.latitude = data.latitude != null ? String(data.latitude) : null;
    if (data.longitude !== undefined) updateFields.longitude = data.longitude != null ? String(data.longitude) : null;
    if (data.description !== undefined) updateFields.description = data.description;
    if (data.website !== undefined) updateFields.website = data.website || null;

    await CompanyRepository.update(sucursal, updateFields);

    return CompanyRepository.findSucursalByPublicId(publicId) as Promise<Company>;
};

// Cambio de estado de la sucursal
export const toggleStatus = async (publicId: string, data: SucursalStatusInput, user: AuthenticatedUser) => {
    const sucursal = await resolveSucursalForUser(publicId, user);

    await CompanyRepository.update(sucursal, {
        status: data.status,
        user_update: user.user_id,
    });

    return CompanyRepository.findSucursalByPublicId(publicId) as Promise<Company>;
};
