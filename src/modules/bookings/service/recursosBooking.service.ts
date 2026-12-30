import * as SucursalBookingRepository from '../../companys/repository/sucursalBooking.repository';
import * as HourRepository from '../../companys/repository/hour.repository';
import * as PaymentAccountRepository from '../../companys/repository/paymentAccount.repository';
import * as MercadoPagoCredentialRepository from '../../companys/repository/mercadoPagoCredential.repository';
import * as MediaRepository from '../../system/repository/media.repository';
import * as PaymentTypeRepository from '../../system/repository/paymentType.repository';
import * as RecursosBookingRepository from '../repository/recursosBooking.repository';
import * as PaymentRepository from '../repository/paymentBooking.repository';
import { isCashType, isMercadoPagoType } from '../../companys/utils/paymentMethod';
import { NotFoundError } from '../../../shared/errors/CustomErrors';
import { assertEntityAccess } from '../../../shared/utils/accessScope';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { SucursalBookingDetail, SucursalBookingListQuery } from '../../companys/interfaces/sucursalBooking.interface';
import type { OccupancyQuery, PaymentMethod, SpaceOccupancy, SpaceSchedule } from '../interfaces/recursosBooking.interface';

const REVIEWS_LIMIT = 6;

export const findPublishedSpace = async (spacePublicId: string) => {
    const space = await SucursalBookingRepository.findPublishedSpace(spacePublicId);
    if (!space) throw new NotFoundError('Espacio no encontrado o no disponible');
    return space;
};

// Sucursales visibles en el portal de reservas: activas y publicadas.
export const listPublished = async (query: SucursalBookingListQuery) => SucursalBookingRepository.findPublished(query);

// Detalle de una sucursal publicada con portada, valoración promedio y últimas reseñas aprobadas.
export const getPublishedDetail = async (publicId: string): Promise<SucursalBookingDetail> => {
    const sucursal = await SucursalBookingRepository.findPublishedByPublicId(publicId);
    if (!sucursal) throw new NotFoundError('Sucursal no encontrada o no disponible');

    const [banner, rating, reviews] = await Promise.all([
        MediaRepository.findPrimary(sucursal.company_id, 'Sucursal', 'COVER'),
        SucursalBookingRepository.findRatingSummary(sucursal.company_id),
        SucursalBookingRepository.findApprovedReviews(sucursal.company_id, REVIEWS_LIMIT),
    ]);

    return { sucursal, banner, rating, reviews };
};

// Espacio publicado con los bloques de horario de toda su semana.
export const getSpaceSchedule = async (spacePublicId: string): Promise<SpaceSchedule> => {
    const space = await findPublishedSpace(spacePublicId);
    const hours = await HourRepository.findBySpace(space.space_id);
    return { space, hours };
};

// Reservas vigentes y holds activos del espacio publicado entre dos fechas; userId marca los holds propios.
export const getSpaceOccupancy = async (spacePublicId: string, { startDate, endDate }: OccupancyQuery, userId: number | null): Promise<SpaceOccupancy> => {
    const space = await findPublishedSpace(spacePublicId);
    const [bookings, holds] = await Promise.all([
        RecursosBookingRepository.findActiveBookings(space.space_id, startDate, endDate),
        RecursosBookingRepository.findActiveHolds(space.space_id, startDate, endDate),
    ]);
    return { bookings, holds, userId };
};

/** Métodos con los que cobra la sucursal publicada: efectivo, cuentas manuales y Mercado Pago conectado; los datos de la cuenta manual solo con sesión. */
export const getPaymentMethods = async (publicId: string, hasSession: boolean): Promise<PaymentMethod[]> => {
    const sucursal = await SucursalBookingRepository.findPublishedKeys(publicId);
    if (!sucursal) throw new NotFoundError('Sucursal no encontrada o no disponible');

    const [types, accounts, credential] = await Promise.all([
        PaymentTypeRepository.findAllActiveByCountry(sucursal.country_id),
        PaymentAccountRepository.listBySucursal(sucursal.company_id),
        MercadoPagoCredentialRepository.findBySucursalId(sucursal.company_id),
    ]);
    const publicKey = credential?.public_key;

    return types.flatMap((type): PaymentMethod[] => {
        if (isCashType(type)) return [{ type, account: null, publicKey: null }];
        if (isMercadoPagoType(type)) return publicKey ? [{ type, account: null, publicKey }] : [];
        const account = accounts.find((item) => String(item.payment_type_id) === String(type.payment_type_id));
        return account ? [{ type, account: hasSession ? account : null, publicKey: null }] : [];
    });
};

// Ticket de un pago: el cliente del portal solo ve los suyos (si no, 404); el panel, los de sucursales en su alcance.
export const getTicket = async (receiptNumber: string, user: AuthenticatedUser) => {
    const payment = await PaymentRepository.findTicketByReceipt(receiptNumber);
    const isClient = user.app === 'booking';
    if (!payment || (isClient && Number(payment.user_id) !== Number(user.user_id))) throw new NotFoundError('Ticket no encontrado');
    if (!isClient) await assertEntityAccess(user, payment.sucursal_id);
    return payment;
};
