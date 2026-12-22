/**
 * Baseline: crear tabla dsg_bss_payment_booking
 * Pago (recibo) de un cliente, que agrupa una o varias reservas.
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_payment_booking',
        module: 'bookings',
        order: 29
    },

    async up(queryInterface, sequelize, transaction) {
        const [rows]: any = await sequelize.query(
            `SELECT to_regclass('public.dsg_bss_payment_booking') IS NOT NULL AS exists`, { transaction }
        );
        if (rows[0].exists) {
            console.log('    ⏭️  dsg_bss_payment_booking ya existe — baseline registrado');
            return;
        }

        await queryInterface.createTable('dsg_bss_payment_booking', {
            payment_id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
            public_id: { type: DataTypes.UUID, allowNull: false, comment: 'Identificador público único por fila — lo único expuesto en URLs' },
            receipt_number: { type: DataTypes.STRING(8), allowNull: false, comment: 'Código único del recibo que se entrega al cliente' },
            tenant_id: { type: DataTypes.UUID, allowNull: false },
            sucursal_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_company', key: 'company_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT',
                comment: 'Sucursal que cobra'
            },
            user_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT',
                comment: 'Cliente que paga'
            },
            discount_amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.00, comment: 'Descuento o promoción aplicada al pago' },
            total_amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false, comment: 'Total a pagar: suma de las reservas menos el descuento' },
            moneda: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'PEN' },
            status: {
                type: DataTypes.ENUM('PENDING', 'PARTIAL', 'PAID', 'CANCELED'),
                allowNull: false,
                defaultValue: 'PENDING'
            },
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
                onDelete: 'SET NULL'
            },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
        }, { transaction });

        await queryInterface.addIndex('dsg_bss_payment_booking', ['public_id'], { transaction, unique: true, name: 'unique_payment_public_id' });
        await queryInterface.addIndex('dsg_bss_payment_booking', ['receipt_number'], { transaction, unique: true, name: 'unique_payment_receipt_number' });
        await queryInterface.addIndex('dsg_bss_payment_booking', ['user_id'], { transaction, name: 'idx_payment_user' });
        await queryInterface.addIndex('dsg_bss_payment_booking', ['tenant_id', 'status'], { transaction, name: 'idx_payment_tenant_status' });
        await queryInterface.addIndex('dsg_bss_payment_booking', ['sucursal_id', 'created_at'], { transaction, name: 'idx_payment_sucursal_created' });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_payment_booking', { transaction });
    }
};

module.exports = migration;
