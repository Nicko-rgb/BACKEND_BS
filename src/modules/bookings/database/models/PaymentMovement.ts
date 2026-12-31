/**
 * PaymentMovement - Historial de cobros de un pago (total, adelanto o saldo).
 * Una sola tabla para efectivo, billeteras, transferencias y cobros online.
 */
import { DataTypes, Model, InferAttributes, InferCreationAttributes, CreationOptional, NonAttribute } from 'sequelize';
import sequelize from '../../../../config/db';
import { idPublicId } from '../../../../shared/utils/ids';
import type { PaymentType } from '../../../system/database/models';
import type { User } from '../../../users/database/models';
import type { PaymentBooking } from './PaymentBooking';
import type { MovementDirection, MovementOrigin, PaymentChannel } from '../../interfaces/booking.interface';

import type { MovementStatus } from '../../interfaces/booking.interface';

export class PaymentMovement extends Model<InferAttributes<PaymentMovement>, InferCreationAttributes<PaymentMovement>> {
    declare movement_id: CreationOptional<number>;
    declare public_id: CreationOptional<string>;
    declare payment_id: number;
    declare payment_type_id: number;
    declare channel: PaymentChannel;
    declare origin: CreationOptional<MovementOrigin>;
    declare direction: CreationOptional<MovementDirection>;
    declare amount: string;
    declare status: MovementStatus;
    declare payment_date: Date | null;
    declare received_by: number | null;
    declare status_reason: CreationOptional<string | null>;
    declare payment_proof_url: CreationOptional<string | null>;
    declare payment_proof_number: CreationOptional<string | null>;
    declare payment_reference: CreationOptional<string | null>;
    declare transaction_id: CreationOptional<string | null>;
    declare payment_gateway: CreationOptional<string | null>;
    declare gateway_response: CreationOptional<unknown | null>;
    declare comision_aplicada: CreationOptional<string>;
    declare user_create: number;
    declare user_update: CreationOptional<number | null>;
    declare readonly created_at: CreationOptional<Date>;
    declare readonly updated_at: CreationOptional<Date>;
    declare payment_type?: NonAttribute<PaymentType>;
    declare payment?: NonAttribute<PaymentBooking>;
    declare receiver?: NonAttribute<User>;
    declare creator?: NonAttribute<User>;
    declare updater?: NonAttribute<User>;
}

PaymentMovement.init({
    movement_id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        comment: 'Identificador único del movimiento'
    },
    public_id: {
        type: DataTypes.UUID,
        allowNull: false,
        defaultValue: () => idPublicId(),
        comment: 'Identificador público único por fila — lo único expuesto en URLs'
    },
    payment_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        comment: 'Pago al que pertenece el movimiento',
        references: { model: 'dsg_bss_payment_booking', key: 'payment_id' }
    },
    payment_type_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        comment: 'ID del tipo de pago',
        references: { model: 'dsg_bss_payment_types', key: 'payment_type_id' }
    },
    channel: {
        // VARCHAR: los valores válidos viven en PAYMENT_CHANNELS (booking.interface.ts)
        type: DataTypes.STRING(20),
        allowNull: false,
        comment: 'Canal del cobro: ONLINE (portal) | PRESENCIAL (sucursal)'
    },
    origin: {
        // VARCHAR: los valores válidos viven en MOVEMENT_ORIGINS (booking.interface.ts)
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'CHECKOUT',
        comment: 'Origen del cobro: CHECKOUT (nace con las reservas) | BALANCE (pago del saldo)'
    },
    direction: {
        // VARCHAR: los valores válidos viven en MOVEMENT_DIRECTIONS (booking.interface.ts)
        type: DataTypes.STRING(3),
        allowNull: false,
        defaultValue: 'IN',
        comment: 'Dirección del dinero: IN (cobro) | OUT (devolución del sobrante)'
    },
    amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        comment: 'Monto del movimiento'
    },
    status: {
        type: DataTypes.ENUM('AWAITING_APPROVAL', 'PAID', 'FAILED', 'CANCELED', 'REFUNDED'),
        allowNull: false,
        comment: 'Estado del movimiento'
    },
    payment_date: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Fecha en que se recibió el dinero'
    },
    // ── Cobro presencial ──────────────────────────────────────────
    received_by: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'user_id del empleado/admin que recibió el dinero',
        references: { model: 'dsg_bss_user', key: 'user_id' }
    },
    status_reason: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Motivo del rechazo del comprobante'
    },
    // ── Comprobante de pago (Yape / Plin / Bank Transfer) ─────────
    payment_proof_url: {
        type: DataTypes.STRING(500),
        allowNull: true,
        comment: 'URL de la imagen del comprobante de pago subida por el cliente'
    },
    payment_proof_number: {
        type: DataTypes.STRING(50),
        allowNull: true,
        comment: 'Número de comprobante de pago (Yape / Plin / Bank Transfer)'
    },
    // ── Pasarela online ───────────────────────────────────────────
    payment_reference: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: 'Referencia externa del pago'
    },
    transaction_id: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: 'ID de transacción del gateway de pago'
    },
    payment_gateway: {
        type: DataTypes.STRING(50),
        allowNull: true,
        comment: 'Gateway de pago utilizado (stripe, paypal, mercadopago, etc.)'
    },
    gateway_response: {
        type: DataTypes.JSONB,
        allowNull: true,
        comment: 'Respuesta completa del gateway de pago'
    },
    comision_aplicada: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0.00,
        comment: 'Comisión que cobra la pasarela por la transacción'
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
        comment: 'Usuario que aprobó, rechazó o reembolsó el movimiento'
    },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, {
    sequelize,
    tableName: 'dsg_bss_payment_movement',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
        { name: 'unique_movement_public_id', unique: true, fields: ['public_id'] },
        { name: 'idx_movement_payment', fields: ['payment_id'] },
        { name: 'idx_movement_payment_type', fields: ['payment_type_id'] },
        { name: 'idx_movement_status_date', fields: ['status', 'payment_date'] }
    ],
    comment: 'Cobros de los pagos de reservas'
});

export function associatePaymentMovement(models: { PaymentBooking: typeof PaymentBooking; PaymentType: typeof PaymentType; User: typeof User }): void {
    PaymentMovement.belongsTo(models.PaymentBooking, { foreignKey: 'payment_id', as: 'payment' });
    PaymentMovement.belongsTo(models.PaymentType, { foreignKey: 'payment_type_id', as: 'payment_type' });
    PaymentMovement.belongsTo(models.User, { foreignKey: 'received_by', as: 'receiver' });
    PaymentMovement.belongsTo(models.User, { foreignKey: 'user_create', as: 'creator' });
    PaymentMovement.belongsTo(models.User, { foreignKey: 'user_update', as: 'updater' });
}
