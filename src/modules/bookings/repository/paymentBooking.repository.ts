import type { CreationAttributes, InferAttributes, Transaction } from 'sequelize';
import { Op } from 'sequelize';
import { PaymentBooking, PaymentMovement } from '../database/models';
import { PaymentType } from '../../system/database/models';

export const findEnabledType = (paymentTypeId: number, countryId: number, transaction: Transaction) => PaymentType.findOne({
    where: {
        payment_type_id: paymentTypeId, is_enabled: true,
        [Op.or]: [{ country_id: countryId }, { country_id: { [Op.is]: null } }],
    }, transaction,
});

export const create = (data: CreationAttributes<PaymentBooking>, transaction: Transaction) => PaymentBooking.create(data, { transaction });

export const update = (payment: PaymentBooking, data: Partial<InferAttributes<PaymentBooking>>, transaction: Transaction) => payment.update(data, { transaction });

// Bloquea el pago: serializa sus cobros concurrentes.
export const lockById = (paymentId: number, transaction: Transaction) => PaymentBooking.findByPk(paymentId, {
    transaction, lock: transaction.LOCK.UPDATE,
});

export const findByPublicId = (publicId: string) => PaymentBooking.findOne({ where: { public_id: publicId } });

export const createMovement = (data: CreationAttributes<PaymentMovement>, transaction: Transaction) => PaymentMovement.create(data, { transaction });

export const findMovementByPublicId = (publicId: string, transaction: Transaction) => PaymentMovement.findOne({
    where: { public_id: publicId }, transaction,
});

/** Pago por código de recibo con su sucursal y empresa, cliente, reservas con su espacio y solo los movimientos cobrados. */
export const findTicketByReceipt = (receiptNumber: string) => PaymentBooking.findOne({
    where: { receipt_number: receiptNumber },
    include: [
        {
            association: 'sucursal', attributes: ['company_id', 'name', 'address', 'phone_cell', 'document'],
            include: [{ association: 'parentCompany', attributes: ['name', 'document'] }],
        },
        { association: 'user', attributes: ['first_name', 'last_name', 'email', 'phone'] },
        {
            association: 'bookings',
            attributes: ['public_id', 'booking_date', 'start_time', 'end_time', 'status', 'total_amount'],
            separate: true,
            order: [['booking_date', 'ASC'], ['start_time', 'ASC'], ['booking_id', 'ASC']],
            include: [{ association: 'space', attributes: ['name'] }],
        },
        {
            association: 'movements',
            where: { status: 'PAID' },
            required: false,
            attributes: ['movement_id', 'public_id', 'payment_id', 'payment_type_id', 'channel', 'direction', 'amount', 'status', 'status_reason', 'payment_date', 'created_at'],
            separate: true,
            order: [['movement_id', 'ASC']],
            include: [{ association: 'payment_type', attributes: ['payment_type_id', 'name'] }],
        },
    ],
});

const userName = ['first_name', 'last_name'];

// Movimiento con su tipo de pago, quién lo registró, recibió y modificó, y el recibo de su pago.
export const findMovementDetails = (publicId: string) => PaymentMovement.findOne({
    where: { public_id: publicId },
    include: [
        { association: 'payment_type', attributes: ['name'] },
        { association: 'receiver', attributes: userName },
        { association: 'creator', attributes: userName },
        { association: 'updater', attributes: userName },
        { association: 'payment', attributes: ['payment_id', 'receipt_number', 'moneda'] },
    ],
});

export const updateMovement = (movement: PaymentMovement, data: Partial<InferAttributes<PaymentMovement>>, transaction: Transaction) =>
    movement.update(data, { transaction });

// Movimientos de un pago en orden de registro.
// Movimiento de Mercado Pago por la external_reference enviada al cobrar.
export const findGatewayMovement = (reference: string, transaction: Transaction) => PaymentMovement.findOne({
    where: { transaction_id: reference, payment_gateway: 'MERCADOPAGO' }, transaction,
});

// Movimientos de Mercado Pago en proceso creados antes de la fecha.
export const findStaleGatewayMovements = (createdBefore: Date) => PaymentMovement.findAll({
    where: { status: 'AWAITING_APPROVAL', payment_gateway: 'MERCADOPAGO', created_at: { [Op.lt]: createdBefore } },
});

export const findById = (paymentId: number) => PaymentBooking.findByPk(paymentId);

// Pago con todas sus reservas y movimientos, para responder al checkout y al pago del saldo.
export const findWithDetails = (paymentId: number) => PaymentBooking.findByPk(paymentId, {
    include: [
        { association: 'bookings', separate: true, order: [['booking_date', 'ASC'], ['start_time', 'ASC']] },
        { association: 'movements', separate: true, order: [['movement_id', 'ASC']], include: [{ association: 'payment_type', attributes: ['payment_type_id', 'name'] }] },
    ],
});

export const findMovements = (paymentId: number, transaction: Transaction) => PaymentMovement.findAll({
    where: { payment_id: paymentId }, order: [['movement_id', 'ASC']], transaction,
});
