import type { CreationAttributes, Transaction } from 'sequelize';
import { SaaSInvoice } from '../database/models';
import { toSequelizePagination } from '../../../shared/utils/paginate';
import type { PaginationQuery } from '../../../shared/types/pagination';

export const findAllBySubscriptionId = async (subscriptionId: number, query: PaginationQuery) => {
    return SaaSInvoice.findAndCountAll({
        where: { subscription_id: subscriptionId },
        order: [['period_start', 'DESC'], ['invoice_id', 'DESC']],
        ...toSequelizePagination(query),
    });
};

export const findByGatewayInvoiceId = async (gatewayInvoiceId: string, transaction?: Transaction) => {
    return SaaSInvoice.findOne({ where: { gateway_invoice_id: gatewayInvoiceId }, transaction });
};

export const existsBySubscriptionId = async (subscriptionId: number, transaction: Transaction) => {
    return (await SaaSInvoice.count({ where: { subscription_id: subscriptionId }, transaction })) > 0;
};

export const findByGatewayPaymentId = async (gatewayPaymentId: string) => {
    return SaaSInvoice.findOne({ where: { gateway_payment_id: gatewayPaymentId } });
};

export const create = async (data: CreationAttributes<SaaSInvoice>, transaction: Transaction) => {
    return SaaSInvoice.create(data, { transaction });
};

export const update = async (invoice: SaaSInvoice, data: Partial<CreationAttributes<SaaSInvoice>>, transaction: Transaction) => {
    return invoice.update(data, { transaction });
};
