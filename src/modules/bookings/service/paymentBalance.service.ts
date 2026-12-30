import { randomUUID } from 'crypto';
import sequelize from '../../../config/db';
import { BadRequestError, NotFoundError } from '../../../shared/errors/CustomErrors';
import { buildFileUrl } from '../../../shared/middlewares/uploadMiddleware';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import { removePhysicalFile } from '../../system/service/mediaCore.service';
import * as BookingRepository from '../repository/bookingAdmin.repository';
import * as PaymentRepository from '../repository/paymentBooking.repository';
import { findPublishedSpace } from './recursosBooking.service';
import { resolvePaymentStrategy } from './paymentStrategies';
import * as BookingGatewayService from './bookingGateway.service';
import { PAYABLE_BOOKING_STATUSES } from '../interfaces/booking.interface';
import { fromCents, planCollection, sumCents, toCents } from '../utils/bookingPayments';
import { IN_PROCESS_MESSAGE, rejectionMessage } from '../utils/gatewayPayments';
import type { PaymentDetailsInput } from '../interfaces/checkout.interface';

/**
 * Pago del saldo por el cliente dueño del pago, con Plin (comprobante por revisar), Yape o tarjeta; el efectivo se paga en la sucursal.
 * Sin monto paga lo que falta; nunca más que el saldo menos lo que está por confirmar. Un cobro rechazado solo falla ese movimiento.
 */
export const payBalance = async (paymentPublicId: string, input: PaymentDetailsInput, user: AuthenticatedUser, proof?: Express.Multer.File) => {
    try {
        const found = await PaymentRepository.findByPublicId(paymentPublicId);
        if (!found || Number(found.user_id) !== Number(user.user_id)) throw new NotFoundError('Pago no encontrado');
        const bookings = await BookingRepository.findWithSpaceByPaymentId(found.payment_id);
        const payable = bookings.find((booking) => (PAYABLE_BOOKING_STATUSES as readonly string[]).includes(booking.status));
        if (found.status === 'CANCELED' || !payable) throw new BadRequestError('El pago no tiene reservas vigentes');
        const space = await findPublishedSpace(payable.space!.public_id);

        const { payment, strategy, context } = await sequelize.transaction(async (transaction) => {
            const payment = (await PaymentRepository.lockById(found.payment_id, transaction))!;
            const paymentType = await PaymentRepository.findEnabledType(input.paymentTypeId, space.sucursal!.country!.country_id, transaction);
            if (!paymentType) throw new BadRequestError('El método de pago no está disponible en el país de la sucursal');
            const strategy = resolvePaymentStrategy(paymentType);

            const movements = await PaymentRepository.findMovements(payment.payment_id, transaction);
            const totalCents = toCents(payment.total_amount);
            const paidCents = sumCents(movements, 'PAID');
            const awaitingCents = sumCents(movements, 'AWAITING_APPROVAL');
            const requestedCents = input.amount === undefined ? totalCents - paidCents - awaitingCents : toCents(input.amount);
            const { cents } = planCollection(totalCents, paidCents, requestedCents, awaitingCents);

            const amount = fromCents(cents);
            const context = { space, paymentType, total: payment.total_amount, amount, input, proof, user, reference: randomUUID() };
            const draft = strategy.movement(context);
            if (!draft) throw new BadRequestError('El saldo en efectivo se paga en la sucursal');
            await strategy.validate(context, transaction);
            await PaymentRepository.createMovement({
                ...draft, payment_id: payment.payment_id, payment_type_id: paymentType.payment_type_id, origin: 'BALANCE', user_create: user.user_id,
            }, transaction);
            return { payment, strategy, context };
        });

        if (!strategy.charge) {
            return { payment: (await PaymentRepository.findWithDetails(payment.payment_id))!, message: 'Comprobante enviado. Está en revisión' };
        }
        const outcome = await strategy.charge(context);
        await BookingGatewayService.settle(context.reference, outcome);
        if (outcome.status === 'FAILED') throw new BadRequestError(rejectionMessage(outcome.detail));
        return {
            payment: (await PaymentRepository.findWithDetails(payment.payment_id))!,
            message: outcome.status === 'PAID' ? 'Pago aprobado' : IN_PROCESS_MESSAGE,
        };
    } catch (error) {
        if (proof) removePhysicalFile(buildFileUrl(proof));
        throw error;
    }
};
