/**
 * Seed demo: empresa + sucursal de ejemplo (solo desarrollo).
 *
 * Crea en una sola transacción, replicando company.service.ts::register y
 * sucursal.service.ts::register:
 *   - Empresa principal en Perú (iso PE, ubigeo 250101 Callería/Coronel
 *     Portillo/Ucayali), con su propio tenant_id — is_enabled 'A'.
 *   - Dueño (rol super_admin) con DNI peruano, asignado a la empresa.
 *   - Suscripción ACTIVE al plan Pro, gateway MANUAL — igual que el alta sin MercadoPago.
 *   - Factura INITIAL pagada del primer período de esa suscripción, en soles.
 *   - Una sucursal (también en Callería) que hereda RUC y tenant_id del padre.
 *   - Un usuario rol administrador asignado a la sucursal.
 *
 * `environment: 'demo'` — seederRunner.ts solo ejecuta los demo cuando
 * NODE_ENV !== 'production', así que en producción se omite solo.
 * `dependsOnSystemUser: true` — recibe el user_id del system para user_create/created_by.
 * `order: 49` — después de ubigeo (48), planes SaaS (27), system user (12) y roles (11).
 *
 * Idempotente: si el email del dueño ya existe, no crea nada (además `runOnce`
 * registra seed_name en dsg_bss_seed_meta para no repetirlo).
 *
 * Credenciales demo (desarrollo):
 *   dueño:  dueno.demo@demo.pe  / Demo1234*
 *   admin:   admin.demo@demo.pe  / Demo1234*
 */
import bcrypt from 'bcryptjs';
import { idPublicId } from '../../../../shared/utils/ids';
import type { SeederConfig } from '../../../../../scripts/seederRunner';
import sequelize from '../../../../config/db';
import * as CompanyRepository from '../../repository/company.repository';
import * as UserRepository from '../../../users/repository/user.repository';
import * as UserCompanyRepository from '../../../users/repository/userCompany.repository';
import * as UserPermissionRepository from '../../../users/repository/userPermission.repository';
import * as SaaSSubscriptionRepository from '../../../saas/repository/saasSubscription.repository';
import * as SaaSInvoiceRepository from '../../../saas/repository/saasInvoice.repository';
import { SaaSPlan } from '../../../saas/database/models';
import * as RoleRepository from '../../../system/repository/role.repository';
import * as CountryRepository from '../../../system/repository/country.repository';
import * as UbigeoRepository from '../../../system/repository/ubigeo.repository';

const PERU_ISO = 'PE';
const CALLERIA_UBIGEO_CODE = '250101'; // Callería, Coronel Portillo, Ucayali (distrito/provincia/departamento)

const OWNER_EMAIL = 'dueno@gmail.com';
const ADMIN_EMAIL = 'admin@gmail.com';
const DEMO_PASSWORD = '12345678';
const COMPANY_DOCUMENT = '20123456789';

const seedFn = async (systemUserId?: number): Promise<void> => {
    if (!systemUserId) {
        throw new Error('demoCompanySeed necesita systemUserId — seederRunner lo provee con dependsOnSystemUser.');
    }

    // Idempotencia — si ya se corrió (o alguien registró este email), no duplicar.
    if (await UserRepository.findByEmail(OWNER_EMAIL)) return;
    if (await CompanyRepository.findByDocument(COMPANY_DOCUMENT)) {
        throw new Error(`Ya existe una empresa con RUC ${COMPANY_DOCUMENT} — liberá ese documento antes de correr demoCompanySeed.`);
    }

    const country = await CountryRepository.findByIsoCountry(PERU_ISO);
    if (!country || !country.is_active) {
        throw new Error('Perú (PE) no existe o no está activo — corré countrySeed antes que demoCompanySeed.');
    }
    const calleria = await UbigeoRepository.findByCode(CALLERIA_UBIGEO_CODE);
    if (!calleria) {
        throw new Error(`Ubigeo ${CALLERIA_UBIGEO_CODE} (Callería) no encontrado — corré ubigeoSeed antes que demoCompanySeed.`);
    }

    const proPlan = await SaaSPlan.findOne({ where: { code: 'PRO', is_active: true } });
    if (!proPlan) {
        throw new Error('Plan PRO no encontrado — corré saasPlansSeed antes que demoCompanySeed.');
    }

    const superAdminRole = await RoleRepository.findByKey('super_admin');
    const adminRole = await RoleRepository.findByKey('administrador');
    if (!superAdminRole || !adminRole) {
        throw new Error('Roles super_admin/administrador no encontrados — corré roleSeed antes que demoCompanySeed.');
    }

    const tenantId = idPublicId();
    const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, 10);

    await sequelize.transaction(async (transaction) => {
        // Dueño ───────────────────────────────────────────────────────────────
        const owner = await UserRepository.create({
            first_name: 'Nixon',
            last_name: 'ML',
            email: OWNER_EMAIL,
            password: hashedPassword,
            social_id: null,
            social_provider: null,
            role_id: superAdminRole.role_id,
            tenant_id: tenantId,
            is_enabled: true,
            country_id: country.country_id,
            date_birth: '2002-01-15',
            gender: null,
            document_type: 'IDENTITY_CARD',
            document_number: '12345678',
            phone: '999888777',
            ubigeo_id: calleria.ubigeo_id,
            preferences: null,
            default_payment_type_id: null,
            user_create: systemUserId,
        }, transaction);

        // Empresa ─────────────────────────────────────────────────────────────
        const company = await CompanyRepository.create({            
            name: 'Empresa Pucallpa',
            address: 'Av. Miraflores 1230 Mz 20',
            document: COMPANY_DOCUMENT,
            phone_cell: '987654321',
            phone: '014221234',
            website: null,
            country_id: country.country_id,
            ubigeo_id: calleria.ubigeo_id,
            tenant_id: tenantId,
            public_id: idPublicId(),
            parent_company_id: null,
            status: null,
            postal_code: null,
            latitude: null,
            longitude: null,
            description: null,
            is_enabled: 'A',
            owner_user_id: owner.user_id,
            user_create: systemUserId,
            user_update: null,
        }, transaction);

        await UserCompanyRepository.create({
            user_id: owner.user_id,
            company_id: company.company_id,
            tenant_id: tenantId,
            created_by: systemUserId,
        }, transaction);

        // Set inicial = plantilla del rol (igual que el alta real).
        await UserPermissionRepository.grantRoleDefaults(
            Number(owner.user_id),
            Number(superAdminRole.role_id),
            systemUserId,
            transaction
        );

        // Suscripción Pro ACTIVE (gateway MANUAL, con tarjeta demo para ver el medio de pago) ───────
        const now = new Date();
        const periodEnd = new Date(now);
        periodEnd.setDate(periodEnd.getDate() + 30);

        const subscription = await SaaSSubscriptionRepository.create({
            plan_id: proPlan.plan_id,
            public_id: idPublicId(),
            status: 'ACTIVE',
            is_effective: true,
            billing_period: 'monthly',
            gateway: 'MANUAL',
            gateway_payment_id: null,
            gateway_payer_email: null,
            gateway_card_brand: 'master',
            gateway_card_type: 'credit_card',
            gateway_card_last_four: '0604',
            current_period_start: now,
            current_period_end: periodEnd,
            cancel_at_period_end: false,
            lead_uuid: null,
        }, transaction);

        await SaaSSubscriptionRepository.linkToCompany(subscription.subscription_id, company.company_id, true, transaction);

        await SaaSInvoiceRepository.create({
            subscription_id: Number(subscription.subscription_id),
            company_id: Number(company.company_id),
            plan_id: Number(proPlan.plan_id),
            plan_name: proPlan.name,
            plan_code: proPlan.code,
            billing_period: 'monthly',
            period_start: now,
            period_end: periodEnd,
            amount: proPlan.price_monthly,
            currency: 'PEN',
            status: 'PAID',
            type: 'INITIAL',
            gateway: 'MANUAL',
            gateway_invoice_id: null,
            payer_email: OWNER_EMAIL,
            paid_at: now,
        }, transaction);

        // Sucursal (hereda RUC y tenant del padre) ────────────────────────────
        const sucursal = await CompanyRepository.create({
            name: 'Sucursal Pucallpa',
            address: 'Av. Grau 400 Calleria',
            document: COMPANY_DOCUMENT,
            phone_cell: '987650001',
            phone: null,
            website: null,
            country_id: country.country_id,
            ubigeo_id: calleria.ubigeo_id,
            tenant_id: tenantId,
            public_id: idPublicId(),
            parent_company_id: company.company_id,
            status: 'ACTIVE',
            postal_code: null,
            latitude: '-8.382500',
            longitude: '-74.549000',
            description: 'Sucursal de demostración',
            is_enabled: null,
            owner_user_id: null,
            user_create: systemUserId,
            user_update: null,
        }, transaction);

        // Auto-grant del dueño a la sucursal — igual que sucursal.service.ts::register.
        await UserCompanyRepository.createSucursal({
            user_id: owner.user_id,
            sucursal_id: sucursal.company_id,
            tenant_id: tenantId,
            created_by: systemUserId,
        }, transaction);

        // Administrador de la sucursal ────────────────────────────────────────
        const admin = await UserRepository.create({
            first_name: 'Juan',
            last_name: 'Lucas L',
            email: ADMIN_EMAIL,
            password: hashedPassword,
            social_id: null,
            social_provider: null,
            role_id: adminRole.role_id,
            tenant_id: tenantId,
            is_enabled: true,
            country_id: country.country_id,
            date_birth: '2004-06-20',
            gender: null,
            document_type: 'IDENTITY_CARD',
            document_number: '87654321',
            phone: '987650002',
            ubigeo_id: calleria.ubigeo_id,
            preferences: null,
            default_payment_type_id: null,
            user_create: systemUserId,
        }, transaction);

        await UserCompanyRepository.createSucursal({
            user_id: admin.user_id,
            sucursal_id: sucursal.company_id,
            tenant_id: tenantId,
            created_by: systemUserId,
        }, transaction);

        await UserPermissionRepository.grantRoleDefaults(
            Number(admin.user_id),
            Number(adminRole.role_id),
            systemUserId,
            transaction
        );
    });
};

const config: SeederConfig = {
    seedName: 'demoCompanySeed',
    seedFn,
    environment: 'demo', // seederRunner solo lo corre si NODE_ENV !== 'production'
    dependsOnSystemUser: true,
    order: 49, // después de ubigeo (48), planes SaaS (27), system user (12) y roles (11)
};

module.exports = config;
