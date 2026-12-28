/**
 * Baseline: crear tabla dsg_bss_booking
 * Reservas de espacios deportivos.
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_booking',
        module: 'bookings',
        order: 30
    },

    async up(queryInterface, sequelize, transaction) {
        const [rows]: any = await sequelize.query(
            `SELECT to_regclass('public.dsg_bss_booking') IS NOT NULL AS exists`, { transaction }
        );
        if (rows[0].exists) {
            console.log('    ⏭️  dsg_bss_booking ya existe — baseline registrado');
            return;
        }

        await queryInterface.createTable('dsg_bss_booking', {
            booking_id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
            public_id: { type: DataTypes.UUID, allowNull: false, comment: 'Identificador público único por fila — lo único expuesto en URLs' },
            payment_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_payment_booking', key: 'payment_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT'
            },
            space_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_space', key: 'space_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT'
            },
            booking_date: { type: DataTypes.DATEONLY, allowNull: false },
            start_time: { type: DataTypes.TIME, allowNull: false },
            end_time: { type: DataTypes.TIME, allowNull: false },
            status: {
                type: DataTypes.ENUM('PENDING', 'CONFIRMED', 'RESCHEDULED', 'CANCELED', 'COMPLETED', 'NO_SHOW', 'REJECTED'),
                defaultValue: 'PENDING'
            },
            total_amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
            notes: { type: DataTypes.TEXT, allowNull: true },
            cancellation_reason: { type: DataTypes.TEXT, allowNull: true },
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

        await queryInterface.addIndex('dsg_bss_booking', ['space_id', 'booking_date', 'status'], { transaction, name: 'idx_booking_space_date_status' });
        await queryInterface.addIndex('dsg_bss_booking', ['space_id', 'booking_date', 'start_time', 'end_time'], { transaction, name: 'idx_booking_space_time_range' });
        await queryInterface.addIndex('dsg_bss_booking', ['public_id'], { transaction, unique: true, name: 'unique_booking_public_id' });
        await queryInterface.addIndex('dsg_bss_booking', ['payment_id'], { transaction, name: 'idx_booking_payment' });

        // Barrera anti doble-reserva a nivel de BD — requiere btree_gist para combinar
        // columnas escalares (=) con rangos (&&) en el mismo índice EXCLUDE ─────────────
        await sequelize.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`, { transaction });

        await sequelize.query(
            `ALTER TABLE dsg_bss_booking
             ADD CONSTRAINT excl_booking_no_overlap
             EXCLUDE USING gist (
                 space_id     WITH =,
                 booking_date WITH =,
                 numrange(
                     (EXTRACT(EPOCH FROM start_time) / 60)::numeric,
                     (EXTRACT(EPOCH FROM end_time)   / 60)::numeric
                 ) WITH &&
             ) WHERE (status IN ('PENDING', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'NO_SHOW'))`,
            { transaction }
        );
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_booking', { transaction });
    }
};

module.exports = migration;
