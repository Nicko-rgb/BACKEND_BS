// Agrega a dsg_bss_payment_movement el origen del cobro: el que nace con las reservas o un pago del saldo.
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Add origin to dsg_bss_payment_movement',
        module: 'bookings',
        order: 51
    },

    async up(queryInterface, _sequelize, transaction) {
        const columns = await queryInterface.describeTable('dsg_bss_payment_movement');
        if (columns.origin) return;
        await queryInterface.addColumn('dsg_bss_payment_movement', 'origin', {
            type: DataTypes.STRING(20),
            allowNull: false,
            defaultValue: 'CHECKOUT',
            comment: 'Origen del cobro: CHECKOUT (nace con las reservas) | BALANCE (pago del saldo)',
        }, { transaction });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.removeColumn('dsg_bss_payment_movement', 'origin', { transaction });
    }
};

module.exports = migration;
