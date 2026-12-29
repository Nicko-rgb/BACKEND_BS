import logger from '../../../../config/logger';
import { isSandbox } from '../../../../config/mercadopago';
import { BadRequestError } from '../../../../shared/errors/CustomErrors';
import { readErrorProp } from '../../../../shared/errors/errorUtils';
import * as MercadoPagoCredentialRepository from '../../../companys/repository/mercadoPagoCredential.repository';
import { findByReference, sucursalPayments } from '../bookingGateway.service';
import { GATEWAY, failedOutcome, inProcessOutcome, toGatewayOutcome } from '../../utils/gatewayPayments';
import type { CheckoutContext, PaymentStrategy } from '../../interfaces/checkout.interface';

// Con credenciales de prueba el pagador tiene que ser el comprador de prueba.
const payerEmail = ({ input, user }: CheckoutContext) => (isSandbox && process.env.MP_TEST_PAYER_EMAIL) || input.payerEmail || user.email;

/**
 * Cobro con la cuenta de Mercado Pago de la sucursal: el movimiento nace EN PROCESO y `charge` cobra con el token del SDK.
 * Sin respuesta de Mercado Pago busca el pago por external_reference; si no aparece, queda en proceso para el webhook o el job.
 */
const mercadoPagoStrategy = (label: string, paymentMethodId: (context: CheckoutContext) => string | undefined): PaymentStrategy => ({
    message: 'Pago aprobado. Tu reserva está confirmada',
    validate: async (context, transaction) => {
        if (!await MercadoPagoCredentialRepository.findBySucursalId(context.space.sucursal_id, transaction)) {
            throw new BadRequestError(`La sucursal no cobra con ${label}`);
        }
        if (!context.input.token || !paymentMethodId(context)) throw new BadRequestError(`Completa los datos del pago con ${label}`);
        if (!payerEmail(context)) throw new BadRequestError('Tu cuenta no tiene un correo para el pago en línea');
    },
    movement: ({ amount, reference }) => ({
        channel: 'ONLINE', amount, status: 'AWAITING_APPROVAL', payment_date: null, received_by: null,
        payment_gateway: GATEWAY, transaction_id: reference,
    }),
    charge: async (context) => {
        const { space, amount, input, reference } = context;
        const payments = await sucursalPayments(space.sucursal_id);
        try {
            const response = await payments.create({
                body: {
                    transaction_amount: Number(amount),
                    token: input.token,
                    payment_method_id: paymentMethodId(context),
                    installments: input.installments ?? 1,
                    ...(input.issuerId && { issuer_id: Number(input.issuerId) }),
                    description: `Reserva ${space.name}`,
                    external_reference: reference,
                    ...(process.env.MP_NOTIFICATION_URL && { notification_url: process.env.MP_NOTIFICATION_URL }),
                    payer: { email: payerEmail(context) },
                },
                requestOptions: { idempotencyKey: reference },
            });
            return toGatewayOutcome(response);
        } catch (error) {
            const status = Number(readErrorProp(error, 'status'));
            logger.warn(`[MP Reservas] Cobro ${reference} sin respuesta válida (HTTP ${status || 'N/A'})`, {
                message: readErrorProp(error, 'message'), cause: readErrorProp(error, 'cause'),
            });
            const found = await findByReference(payments, reference).catch(() => null);
            if (found) return toGatewayOutcome(found);
            return status >= 400 && status < 500 ? failedOutcome(null) : inProcessOutcome;
        }
    },
});

export const yapeStrategy = mercadoPagoStrategy('Yape', () => 'yape');
export const cardStrategy = mercadoPagoStrategy('tarjeta', ({ input }) => input.paymentMethodId);
