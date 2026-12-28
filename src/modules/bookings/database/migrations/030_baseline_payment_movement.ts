/**
 * Baseline: crear tabla dsg_bss_payment_movement
 * Cobros de un pago (total, adelanto o saldo), en efectivo o por cualquier otro medio.
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_payment_movement',
        module: 'bookings',
        order: 30
    },

    async up(queryInterface, sequelize, transaction) {
        const [rows]: any = await sequelize.query(
            `SELECT to_regclass('public.dsg_bss_payment_movement') IS NOT NULL AS exists`, { transaction }
        );
        if (rows[0].exists) {
            console.log('    ⏭️  dsg_bss_payment_movement ya existe — baseline registrado');
            return;
        }

        await queryInterface.createTable('dsg_bss_payment_movement', {
            movement_id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
            public_id: { type: DataTypes.UUID, allowNull: false, comment: 'Identificador público único por fila — lo único expuesto en URLs' },
            payment_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_payment_booking', key: 'payment_id' },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            payment_type_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_payment_types', key: 'payment_type_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT'
            },
            channel: { type: DataTypes.STRING(20), allowNull: false, comment: 'Canal del cobro: ONLINE (portal) | PRESENCIAL (sucursal)' },
            amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
            status: {
                type: DataTypes.ENUM('AWAITING_APPROVAL', 'PAID', 'FAILED', 'CANCELED', 'REFUNDED'),
                allowNull: false
            },
            payment_date: { type: DataTypes.DATE, allowNull: true },
            received_by: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL'
            },
            status_reason: { type: DataTypes.TEXT, allowNull: true, comment: 'Motivo del rechazo del comprobante' },
            payment_proof_url: { type: DataTypes.STRING(500), allowNull: true },
            payment_proof_number: { type: DataTypes.STRING(50), allowNull: true },
            payment_reference: { type: DataTypes.STRING(255), allowNull: true },
            transaction_id: { type: DataTypes.STRING(255), allowNull: true },
            payment_gateway: { type: DataTypes.STRING(50), allowNull: true },
            gateway_response: { type: DataTypes.JSONB, allowNull: true },
            comision_aplicada: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.00 },
            user_create: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT'
            },
            user_update: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL',
                comment: 'Usuario que aprobó, rechazó o reembolsó el movimiento'
            },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
        }, { transaction });

        await queryInterface.addIndex('dsg_bss_payment_movement', ['public_id'], { transaction, unique: true, name: 'unique_movement_public_id' });
        await queryInterface.addIndex('dsg_bss_payment_movement', ['payment_id'], { transaction, name: 'idx_movement_payment' });
        await queryInterface.addIndex('dsg_bss_payment_movement', ['payment_type_id'], { transaction, name: 'idx_movement_payment_type' });
        await queryInterface.addIndex('dsg_bss_payment_movement', ['status', 'payment_date'], { transaction, name: 'idx_movement_status_date' });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_payment_movement', { transaction });
    }
};

module.exports = migration;
