/**
 * PaymentBooking - Pago (recibo) de un cliente.
 * Agrupa una o varias reservas; sus cobros están en PaymentMovement.
 */
import { DataTypes, Model, InferAttributes, InferCreationAttributes, CreationOptional, NonAttribute } from 'sequelize';
import sequelize from '../../../../config/db';
import { idPublicId, idReceipt } from '../../../../shared/utils/ids';
import type { User } from '../../../users/database/models';
import type { Company } from '../../../companys/database/models';
import type { Booking } from './Booking';
import type { PaymentMovement } from './PaymentMovement';
import type { BookingPaymentState } from '../../interfaces/booking.interface';

export class PaymentBooking extends Model<InferAttributes<PaymentBooking>, InferCreationAttributes<PaymentBooking>> {
    declare payment_id: CreationOptional<number>;
    declare public_id: CreationOptional<string>;
    declare receipt_number: CreationOptional<string>;
    declare tenant_id: string;
    declare sucursal_id: number;
    declare user_id: number;
    declare discount_amount: CreationOptional<string>;
    declare total_amount: string;
    declare moneda: CreationOptional<string>;
    declare status: CreationOptional<BookingPaymentState>;
    declare user_create: number;
    declare user_update: number | null;
    declare readonly created_at: CreationOptional<Date>;
    declare readonly updated_at: CreationOptional<Date>;
    declare user?: NonAttribute<User>;
    declare creator?: NonAttribute<User>;
    declare sucursal?: NonAttribute<Company>;
    declare bookings?: NonAttribute<Booking[]>;
    declare movements?: NonAttribute<PaymentMovement[]>;
}

PaymentBooking.init({
    payment_id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        comment: 'Identificador único del pago'
    },
    public_id: {
        type: DataTypes.UUID,
        allowNull: false,
        defaultValue: () => idPublicId(),
        comment: 'Identificador público único por fila — lo único expuesto en URLs'
    },
    receipt_number: {
        type: DataTypes.STRING(8),
        allowNull: false,
        defaultValue: () => idReceipt(),
        comment: 'Código único del recibo que se entrega al cliente'
    },
    tenant_id: {
        type: DataTypes.UUID,
        allowNull: false,
        comment: 'Identificador del tenant para multi-tenancy'
    },
    sucursal_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        comment: 'Sucursal que cobra',
        references: { model: 'dsg_bss_company', key: 'company_id' }
    },
    user_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        comment: 'Cliente que paga',
        references: { model: 'dsg_bss_user', key: 'user_id' }
    },
    discount_amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0.00,
        comment: 'Descuento o promoción aplicada al pago'
    },
    total_amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        comment: 'Total a pagar: suma de las reservas menos el descuento'
    },
    moneda: {
        type: DataTypes.STRING(3),
        allowNull: false,
        defaultValue: 'PEN',
        comment: 'Código de moneda (ISO 4217)'
    },
    status: {
        type: DataTypes.ENUM('PENDING', 'PARTIAL', 'PAID', 'CANCELED'),
        allowNull: false,
        defaultValue: 'PENDING',
        comment: 'Estado de cobro según sus movimientos'
    },
    user_create: {
        type: DataTypes.BIGINT,
        allowNull: false,
        references: { model: 'dsg_bss_user', key: 'user_id' },
        comment: 'Usuario que creó el registro'
    },
    user_update: {
        type: DataTypes.BIGINT,
        allowNull: true,
        references: { model: 'dsg_bss_user', key: 'user_id' },
        comment: 'Usuario que actualizó el registro'
    },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, {
    sequelize,
    tableName: 'dsg_bss_payment_booking',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
        { name: 'unique_payment_public_id', unique: true, fields: ['public_id'] },
        { name: 'unique_payment_receipt_number', unique: true, fields: ['receipt_number'] },
        { name: 'idx_payment_user', fields: ['user_id'] },
        { name: 'idx_payment_tenant_status', fields: ['tenant_id', 'status'] },
        { name: 'idx_payment_sucursal_created', fields: ['sucursal_id', 'created_at'] }
    ],
    comment: 'Pagos (recibos) de los clientes'
});

export function associatePaymentBooking(models: {
    User: typeof User;
    Company: typeof Company;
    Booking: typeof Booking;
    PaymentMovement: typeof PaymentMovement;
}): void {
    PaymentBooking.belongsTo(models.User, { foreignKey: 'user_id', as: 'user' });
    PaymentBooking.belongsTo(models.User, { foreignKey: 'user_create', as: 'creator' });
    PaymentBooking.belongsTo(models.Company, { foreignKey: 'sucursal_id', as: 'sucursal' });
    PaymentBooking.hasMany(models.Booking, { foreignKey: 'payment_id', as: 'bookings' });
    PaymentBooking.hasMany(models.PaymentMovement, { foreignKey: 'payment_id', as: 'movements' });
}
