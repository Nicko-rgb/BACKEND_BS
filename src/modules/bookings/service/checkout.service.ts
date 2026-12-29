import { randomUUID } from 'crypto';
import type { Transaction } from 'sequelize';
import sequelize from '../../../config/db';
import { BadRequestError } from '../../../shared/errors/CustomErrors';
import { buildFileUrl } from '../../../shared/middlewares/uploadMiddleware';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import { removePhysicalFile } from '../../system/service/mediaCore.service';
import * as SpaceRepository from '../../companys/repository/space.repository';
import * as HourRepository from '../../companys/repository/hour.repository';
import type { Space } from '../../companys/database/models';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as HoldRepository from '../repository/holdBooking.repository';
import * as PaymentRepository from '../repository/paymentBooking.repository';
import { findPublishedSpace } from './recursosBooking.service';
import { assertSlotAvailable } from './bookingSlot.service';
import { resolvePaymentStrategy } from './paymentStrategies';
import * as BookingGatewayService from './bookingGateway.service';
import { assertDuration, rangePriceCents, toDayOfWeek, toMinutes } from '../utils/bookingTime';
import { fromCents } from '../utils/bookingPayments';
import { emitToSpaceDate, toBookingSlot, toHoldSlot } from '../utils/bookingSocket';
import { rejectionMessage } from '../utils/gatewayPayments';
import type { HoldSlotInput } from '../interfaces/holdBooking.interface';
import type { CheckoutInput } from '../interfaces/checkout.interface';

// Revalida una franja del cliente y devuelve su precio en centavos según las tarifas del día.
const priceSlot = async (space: Space, slot: HoldSlotInput, transaction: Transaction) => {
    const start = toMinutes(slot.startTime);
    const end = toMinutes(slot.endTime);
    assertDuration(start, end, space.minimum_booking_minutes, space.maximum_booking_minutes);
    await assertSlotAvailable(space, space.sucursal!.country!.time_zone, slot, transaction);
    return rangePriceCents(start, end, await HourRepository.findBySpaceAndDay(space.space_id, toDayOfWeek(slot.date), transaction));
};

const IN_PROCESS_MESSAGE = 'Tu pago está en proceso. Te avisaremos cuando Mercado Pago lo confirme';

/**
 * Convierte los holds activos del cliente en el espacio en un pago PENDING con una reserva PENDING por hold.
 * Franjas y precios salen del servidor. Con pasarela, los holds se conservan hasta conocer el cobro y un rechazo lanza su motivo.
 */
export const checkout = async (input: CheckoutInput, user: AuthenticatedUser, proof?: Express.Multer.File) => {
    try {
        const space = await findPublishedSpace(input.spacePublicId);
        const country = space.sucursal!.country!;

        const result = await sequelize.transaction(async (transaction) => {
            await SpaceRepository.lockById(space.space_id, transaction);
            const holds = await HoldRepository.findUserActive(space.space_id, user.user_id, transaction);
            if (holds.length === 0) throw new BadRequestError('Tu selección venció. Vuelve a elegir tus horarios');

            const paymentType = await PaymentRepository.findEnabledType(input.paymentTypeId, country.country_id, transaction);
            if (!paymentType) throw new BadRequestError('El método de pago no está disponible en el país de la sucursal');
            const strategy = resolvePaymentStrategy(paymentType);

            const slots = holds.map(toHoldSlot);
            const prices: number[] = [];
            for (const slot of slots) prices.push(await priceSlot(space, slot, transaction));
            const amount = fromCents(prices.reduce((sum, cents) => sum + cents, 0));

            const context = { space, paymentType, amount, input, proof, user, reference: randomUUID() };
            await strategy.validate(context, transaction);

            const payment = await PaymentRepository.create({
                tenant_id: space.tenant_id, sucursal_id: space.sucursal_id, user_id: user.user_id,
                total_amount: amount, moneda: country.iso_currency, status: 'PENDING',
                user_create: user.user_id, user_update: null,
            }, transaction);

            const draft = strategy.movement(context);
            const movement = draft && await PaymentRepository.createMovement({
                ...draft, payment_id: payment.payment_id, payment_type_id: paymentType.payment_type_id, user_create: user.user_id,
            }, transaction);

            if (!strategy.charge) await HoldRepository.destroyByIds(holds.map((hold) => hold.hold_id), transaction);
            const bookings = [];
            for (const [index, slot] of slots.entries()) {
                bookings.push(await BookingRepository.create({
                    payment_id: payment.payment_id, space_id: space.space_id,
                    booking_date: slot.date, start_time: `${slot.startTime}:00`, end_time: `${slot.endTime}:00`,
                    status: 'PENDING', total_amount: fromCents(prices[index]), notes: null, cancellation_reason: null, user_update: null,
                }, transaction));
            }

            payment.bookings = bookings;
            payment.movements = movement ? [movement] : [];
            return { payment, slots, strategy, context };
        });

        const { payment, strategy, context } = result;
        if (!strategy.charge) result.slots.forEach((slot) => emitToSpaceDate(space.public_id, slot.date, 'hold:released', slot));
        payment.bookings!.forEach((booking) => emitToSpaceDate(space.public_id, booking.booking_date, 'booking:created', toBookingSlot(booking)));
        if (!strategy.charge) return { payment, message: strategy.message };

        const outcome = await strategy.charge(context);
        await BookingGatewayService.settle(context.reference, outcome);
        if (outcome.status === 'FAILED') throw new BadRequestError(rejectionMessage(outcome.detail));
        return {
            payment: (await PaymentRepository.findWithDetails(payment.payment_id))!,
            message: outcome.status === 'PAID' ? strategy.message : IN_PROCESS_MESSAGE,
        };
    } catch (error) {
        if (proof) removePhysicalFile(buildFileUrl(proof));
        throw error;
    }
};
