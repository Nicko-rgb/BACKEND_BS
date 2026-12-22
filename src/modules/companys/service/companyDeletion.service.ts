import sequelize from '../../../config/db';
import logger from '../../../config/logger';
import * as CompanyRepository from '../repository/company.repository';
import * as MercadoPagoCredentialRepository from '../repository/mercadoPagoCredential.repository';
import * as SaaSSubscriptionRepository from '../../saas/repository/saasSubscription.repository';
import * as BookingAdminRepository from '../../bookings/repository/bookingAdmin.repository';
import * as UserRepository from '../../users/repository/user.repository';
import * as UserCompanyRepository from '../../users/repository/userCompany.repository';
import * as UserPermissionRepository from '../../users/repository/userPermission.repository';
import { cancelOnGatewayOrThrow } from '../../saas/service/subscription.service';
import { notifyCompanyDeleted } from '../../saas/service/subscriptionLifecycle.service';
import { hasFullCompanyAccess } from '../../../shared/utils/accessScope';
import { invalidateUserAuthCache } from '../../../shared/utils/authorizationCache';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../../shared/errors/CustomErrors';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { DeleteCompanyInput } from '../interfaces/company.interface';

const DAY_MS = 24 * 60 * 60 * 1000;

// Empresa raíz por public_id, solo para system o el dueño del tenant.
const findDeletableCompany = async (publicId: string, user: AuthenticatedUser) => {
    const company = await CompanyRepository.findRootIdentityByPublicId(publicId);
    if (!company) throw new NotFoundError('Empresa no encontrada');
    if (hasFullCompanyAccess(user)) return company;

    const ownerUserId = await CompanyRepository.findOwnerUserIdByTenantId(company.tenant_id);
    if (ownerUserId !== user.user_id) throw new ForbiddenError('Solo el dueño de la empresa puede eliminarla.');
    return company;
};

/**
 * Lo que arrastra eliminar la empresa: la principal, el tenant completo con sus usuarios;
 * una hermana, ella y sus sucursales. Con la suscripción y las reservas activas desde ayer (UTC).
 */
export const getDeletionPreview = async (publicId: string, user: AuthenticatedUser) => {
    const company = await findDeletableCompany(publicId, user);
    const companyId = Number(company.company_id);
    const isTenant = company.owner_user_id !== null;

    const rootIds = isTenant ? await CompanyRepository.findRootIdsByTenantId(company.tenant_id) : [companyId];
    const entities = await CompanyRepository.findWithBranchesByRootIds(rootIds);
    const entityIds = entities.map((entity) => Number(entity.company_id));
    const branchIds = entities.filter((entity) => entity.parent_company_id !== null).map((entity) => Number(entity.company_id));
    const fromDate = new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);

    const [userIds, subscription, activeBookings] = await Promise.all([
        isTenant ? UserRepository.findIdsByTenantId(company.tenant_id) : UserCompanyRepository.findUserIdsByEntityIds(entityIds),
        SaaSSubscriptionRepository.findByCompanyId(companyId),
        branchIds.length > 0 ? BookingAdminRepository.countActiveBySucursalIds(branchIds, fromDate) : 0,
    ]);

    return { company, isTenant, entities, entityIds, userIds, subscription, activeBookings };
};

export type CompanyDeletionScope = Awaited<ReturnType<typeof getDeletionPreview>>;

// Borrado físico de un tenant recién registrado cuyo primer pago falló: suscripción, usuarios y empresas.
export const purgeUnpaidTenant = async (tenantId: string, subscriptionId: number) => {
    const [userIds, companyIds] = await Promise.all([
        UserRepository.findIdsByTenantId(tenantId),
        CompanyRepository.findRootIdsByTenantId(tenantId),
    ]);

    await sequelize.transaction(async (transaction) => {
        await SaaSSubscriptionRepository.hardDeleteById(subscriptionId, transaction);
        await UserCompanyRepository.removeByEntityIds(companyIds, transaction);
        await UserPermissionRepository.removeAllByUserIds(userIds, transaction);
        await CompanyRepository.hardDeleteByIds(companyIds, transaction);
        await UserRepository.hardDeleteByIds(userIds, transaction);
    });
    logger.info(`[CompanyDeletion] Tenant ${tenantId} sin pago eliminado físicamente — ${companyIds.length} empresa(s), ${userIds.length} usuario(s)`);
};

/**
 * Elimina (borrado lógico) la empresa y lo que arrastra. La principal cancela antes la suscripción
 * en MercadoPago y elimina a los usuarios del tenant; una hermana solo sale de la suscripción del grupo.
 */
export const deleteCompany = async (publicId: string, { confirmation }: DeleteCompanyInput, user: AuthenticatedUser) => {
    const { company, isTenant, entityIds, userIds, subscription, activeBookings } = await getDeletionPreview(publicId, user);
    if (confirmation !== company.name.trim()) throw new BadRequestError('El nombre escrito no coincide con el de la empresa.');
    if (activeBookings > 0) {
        throw new ConflictError(`No puedes eliminar la empresa: tiene ${activeBookings} reserva(s) pendiente(s) o confirmada(s).`);
    }

    const owner = (await CompanyRepository.findOwnerByTenantId(company.tenant_id))?.owner;
    if (isTenant && subscription) await cancelOnGatewayOrThrow(subscription);

    await sequelize.transaction(async (transaction) => {
        if (isTenant) {
            if (subscription) {
                await SaaSSubscriptionRepository.update(subscription, { status: 'CANCELED', is_effective: false, payment_link_expires_at: null }, transaction);
            }
            await UserPermissionRepository.removeAllByUserIds(userIds, transaction);
            await UserRepository.softDeleteByIds(userIds, transaction);
        } else {
            await SaaSSubscriptionRepository.unlinkCompany(Number(company.company_id), transaction);
        }
        await UserCompanyRepository.removeByEntityIds(entityIds, transaction);
        await MercadoPagoCredentialRepository.removeBySucursalIds(entityIds, transaction);
        await CompanyRepository.softDeleteByIds(entityIds, transaction);
    });

    await Promise.all(userIds.map((userId) => invalidateUserAuthCache(userId)));
    logger.info(`[CompanyDeletion] Empresa ${company.company_id} eliminada por el usuario ${user.user_id} — ${isTenant ? 'tenant completo' : 'empresa hermana'}, ${entityIds.length} entidad(es)`);

    if (owner) {
        await notifyCompanyDeleted({ company, owner, planName: subscription?.plan?.name ?? '', createdBy: user.user_id }, isTenant);
    }
    return { isTenant };
};
