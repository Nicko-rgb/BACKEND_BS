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

export const createMovement = (data: CreationAttributes<PaymentMovement>, transaction: Transaction) => PaymentMovement.create(data, { transaction });

// Movimientos de un pago en orden de registro.
export const findMovements = (paymentId: number, transaction: Transaction) => PaymentMovement.findAll({
    where: { payment_id: paymentId }, order: [['movement_id', 'ASC']], transaction,
});
