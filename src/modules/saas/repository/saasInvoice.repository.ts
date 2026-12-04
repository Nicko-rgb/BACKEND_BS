import type { CreationAttributes, Transaction } from 'sequelize';
import { SaaSInvoice } from '../database/models';

export const findByGatewayInvoiceId = async (gatewayInvoiceId: string, transaction?: Transaction) => {
    return SaaSInvoice.findOne({ where: { gateway_invoice_id: gatewayInvoiceId }, transaction });
};

export const create = async (data: CreationAttributes<SaaSInvoice>, transaction: Transaction) => {
    return SaaSInvoice.create(data, { transaction });
};
