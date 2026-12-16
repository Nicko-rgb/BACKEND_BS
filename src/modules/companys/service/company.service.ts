import { idPublicId } from '../../../shared/utils/ids';
import bcrypt from 'bcryptjs';
import sequelize from '../../../config/db';
import logger from '../../../config/logger';
import * as CompanyRepository from '../repository/company.repository';
import * as SaaSSubscriptionRepository from '../../saas/repository/saasSubscription.repository';
import * as SaaSPlanRepository from '../../saas/repository/saasPlan.repository';
import * as SaaSCheckoutService from '../../saas/service/saasCheckout.service';
import { resolveRegistrationCoverage } from './companyRegistrationScope.service';
import { notifyCompanyActivated, notifyCompanyWelcome } from '../../saas/service/subscriptionLifecycle.service';
import * as UserRepository from '../../users/repository/user.repository';
import * as UserCompanyRepository from '../../users/repository/userCompany.repository';
import * as UserPermissionRepository from '../../users/repository/userPermission.repository';
import * as CountryRepository from '../../system/repository/country.repository';
import * as RoleRepository from '../../system/repository/role.repository';
import { hasFullCompanyAccess, assertEntityAccess, assertTenantAccess, findAccessibleEntityIds } from '../../../shared/utils/accessScope';
import { BadRequestError, ConflictError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { PaymentLinkResult, RegisterCompanyInput, UpdateCompanyInput, ListCompaniesQuery } from '../interfaces/company.interface';
import type { Company } from '../database/models';
import type { Transaction } from 'sequelize';

/**
 * Empresas principales, paginado, con su dueño (resuelto por include en el repository) y su
 * plan (resuelto acá aparte, vía saasSubscription.repository — `companys` no puede importar
 * modelos de `saas` sin crear una dependencia circular, ver nota en Company.ts).
 *
 * `company.view` habilita la acción de listar. `system` ve el catálogo global;
 * los demás ven solo las empresas de sus asignaciones explícitas (accessScope),
 * resueltas en cada request. El JWT no contiene el árbol.
 */
export const list = async (query: ListCompaniesQuery, user: AuthenticatedUser) => {
    const search = query.search?.trim() || undefined;
    if (query.tenantId) assertTenantAccess(user, query.tenantId);
    const companyIds = await findAccessibleEntityIds(user);

    const { rows, count } = await CompanyRepository.findAllPrincipal(query, search, companyIds, query.countryId, query.isEnabled, query.tenantId);
    const plans = await SaaSSubscriptionRepository.findPlansByCompanyIds(rows.map((row) => row.company_id));

    return { rows, count, plans };
};

// Adjunta el dueño del tenant — declarado solo en la empresa primaria.
const withOwner = async (company: Company) => {
    company.owner = (await CompanyRepository.findOwnerByTenantId(company.tenant_id))?.owner;
    return company;
};

/**
 * Detalle de una empresa por `public_id` (lo único expuesto en URLs — nunca `company_id`
 * ni `tenant_id`). Mismo criterio de alcance que `list`: `system` entra a cualquiera,
 * otro rol solo si la empresa está en sus asignaciones (ver accessScope.ts) — el chequeo
 * se hace acá a mano porque el param de la URL es el `public_id`, no el `company_id`.
 */
export const getByPublicId = async (publicId: string, user: AuthenticatedUser) => {
    const company = await CompanyRepository.findByPublicId(publicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');

    await assertEntityAccess(user, Number(company.company_id));

    return withOwner(company);
};

/**
 * Actualiza los datos de la propia empresa — mismo lookup y chequeo de alcance que
 * `getByPublicId` (ver accessScope.ts). Si viene `country_id`, revalida
 * que el país exista y esté activo, mismo criterio que `register`. Si viene `document`,
 * revalida que no choque con el de otra empresa (mismo `findByDocument` que usa `register`,
 * acá excluyendo a la propia empresa del chequeo).
 */
export const updateByPublicId = async (publicId: string, data: UpdateCompanyInput, user: AuthenticatedUser) => {
    const company = await CompanyRepository.findByPublicId(publicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');

    await assertEntityAccess(user, Number(company.company_id));

    if (data.country_id !== undefined) {
        const country = await CountryRepository.findById(data.country_id);
        if (!country) throw new BadRequestError('El país seleccionado no existe.');
        if (!country.is_active) throw new BadRequestError('El país seleccionado no está disponible actualmente.');
    }

    if (data.document !== undefined) {
        const existing = await CompanyRepository.findByDocument(data.document);
        if (existing && Number(existing.company_id) !== Number(company.company_id)) {
            throw new ConflictError('Ya existe una empresa registrada con este número de documento.');
        }
    }

    await CompanyRepository.update(company, { ...data, user_update: user.user_id });

    const updated = await CompanyRepository.findByPublicId(publicId);
    return withOwner(updated!);
};

type NewCompany = RegisterCompanyInput['company'];
type NewOwner = NonNullable<RegisterCompanyInput['owner']>;

// Documento libre y país activo de la empresa a registrar.
export const assertCompanyRegistrable = async (company: NewCompany) => {
    if (await CompanyRepository.findByDocument(company.document)) {
        throw new ConflictError('Ya existe una empresa registrada con este número de documento.');
    }
    const country = await CountryRepository.findById(company.country_id);
    if (!country) throw new BadRequestError('El país seleccionado no existe.');
    if (!country.is_active) throw new BadRequestError('El país seleccionado no está disponible actualmente.');
};

// Fila de la empresa raíz y acceso del dueño a ella; la primaria declara al dueño del tenant y queda pendiente de pago.
const createRootCompany = async (company: NewCompany, ownerUserId: number, tenantId: string, isPrimary: boolean, createdBy: number, transaction: Transaction) => {
    const newCompany = await CompanyRepository.create({
        name: company.name,
        address: company.address,
        document: company.document,
        phone_cell: company.phone_cell,
        phone: company.phone || null,
        website: null,
        country_id: company.country_id,
        ubigeo_id: company.ubigeo_id,
        tenant_id: tenantId,
        public_id: idPublicId(),
        parent_company_id: null,
        status: null,
        postal_code: null,
        latitude: null,
        longitude: null,
        description: null,
        is_enabled: isPrimary ? 'P' : 'A',
        owner_user_id: isPrimary ? ownerUserId : null,
        user_create: createdBy,
        user_update: null,
    }, transaction);

    await UserCompanyRepository.create({
        user_id: ownerUserId,
        company_id: Number(newCompany.company_id),
        tenant_id: tenantId,
        created_by: createdBy,
    }, transaction);

    return newCompany;
};

/**
 * Empresa primaria de un tenant nuevo: dueño super_admin activo con los permisos de su rol y la
 * empresa pendiente de pago ('P'). Sin createdBy (autoalta) la empresa queda creada por el dueño.
 */
export const createPrimaryCompany = async (company: NewCompany, owner: NewOwner, tenantId: string, createdBy: number | null, transaction: Transaction) => {
    const email = owner.email.trim().toLowerCase();
    if (await UserRepository.findByEmail(email)) throw new ConflictError('Ya existe un usuario registrado con este correo electrónico.');
    const role = await RoleRepository.findByKey('super_admin');
    if (!role?.is_active) throw new BadRequestError('El rol no está configurado o activo en el sistema.');

    const newOwner = await UserRepository.create({
        first_name: owner.first_name,
        last_name: owner.last_name,
        email,
        password: await bcrypt.hash(owner.password, 10),
        social_id: null,
        social_provider: null,
        role_id: role.role_id,
        tenant_id: tenantId,
        public_id: idPublicId(),
        is_enabled: true,
        country_id: owner.country_id,
        date_birth: owner.date_birth || null,
        gender: null,
        document_type: owner.document_type,
        document_number: owner.document_number,
        phone: owner.phone,
        ubigeo_id: null,
        preferences: null,
        default_payment_type_id: null,
        user_create: createdBy,
    }, transaction);
    await UserPermissionRepository.grantRoleDefaults(Number(newOwner.user_id), Number(role.role_id), createdBy, transaction);

    const ownerId = Number(newOwner.user_id);
    const newCompany = await createRootCompany(company, ownerId, tenantId, true, createdBy ?? ownerId, transaction);
    return { company: newCompany, owner: newOwner };
};

// Empresa hermana: hereda el dueño del grupo y se suma a su suscripción.
const createSisterCompany = async (company: NewCompany, tenantId: string, subscriptionId: number, createdBy: number, transaction: Transaction) => {
    const inherited = await CompanyRepository.findOwnerByTenantId(tenantId, transaction);
    if (!inherited?.owner) throw new ConflictError('El grupo no tiene un dueño asignado.');

    const newCompany = await createRootCompany(company, Number(inherited.owner.user_id), tenantId, false, createdBy, transaction);
    await SaaSSubscriptionRepository.linkToCompany(subscriptionId, newCompany.company_id, false, transaction);
    return { company: newCompany, owner: inherited.owner };
};

/**
 * Alta desde el panel. Primaria: dueño, empresa, suscripción PENDING y link de pago por correo.
 * Hermana: se vincula a la suscripción y al dueño del grupo.
 */
export const register = async (payload: RegisterCompanyInput, user: AuthenticatedUser) => {
    const { company, owner, plan: planInput } = payload;

    if (hasFullCompanyAccess(user) && !owner) throw new BadRequestError('La empresa primaria requiere un dueño.');
    if (!hasFullCompanyAccess(user) && owner) throw new BadRequestError('La empresa hermana hereda al dueño del grupo.');
    await assertCompanyRegistrable(company);

    const { newCompany, newUser, coverage, subscription } = await sequelize.transaction(async (transaction) => {
        const coverage = await resolveRegistrationCoverage(payload, user, transaction);

        if (coverage.subscriptionId !== null) {
            const sister = await createSisterCompany(company, coverage.tenantId, coverage.subscriptionId, user.user_id, transaction);
            return { newCompany: sister.company, newUser: sister.owner, coverage, subscription: null };
        }

        const primary = await createPrimaryCompany(company, owner!, coverage.tenantId, user.user_id, transaction);
        const subscription = await SaaSCheckoutService.openSubscription({
            companyId: Number(primary.company.company_id),
            planId: coverage.planId,
            billingPeriod: planInput!.billing_period,
            leadUuid: null,
        }, transaction);
        return { newCompany: primary.company, newUser: primary.owner, coverage, subscription };
    });

    // Recarga con el include de dueño (findByIdWithOwner) para poder armar el mismo DTO que
    // usa el listado — la instancia devuelta por Company.create() no trae las asociaciones.
    const companyWithOwner = await CompanyRepository.findByIdWithOwner(newCompany.company_id);
    const plans = await SaaSSubscriptionRepository.findPlansByCompanyIds([newCompany.company_id]);
    const notice = { company: newCompany, owner: newUser, planName: coverage.planName, createdBy: user.user_id };

    if (!subscription) {
        await notifyCompanyActivated(notice);
        return { company: companyWithOwner!, plan: plans[newCompany.company_id] ?? null, paymentLink: null };
    }

    // Fuera de la transacción: un fallo de MercadoPago o del email no revierte el alta.
    let paymentLink: PaymentLinkResult;
    try {
        const plan = await SaaSPlanRepository.findById(coverage.planId);
        const paymentUrl = await SaaSCheckoutService.createPaymentLink(subscription, plan!, newUser.email ?? '');
        paymentLink = await notifyCompanyWelcome(notice, paymentUrl) ? 'SENT' : 'FAILED';
    } catch (err) {
        paymentLink = 'FAILED';
        logger.error(`[CompanyService.register] No se pudo generar o enviar el link de pago de la empresa ${newCompany.company_id}`, { error: err });
    }
    return { company: companyWithOwner!, plan: plans[newCompany.company_id] ?? null, paymentLink };
};
