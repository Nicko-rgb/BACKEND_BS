// Agrega a dsg_bss_payment_movement la dirección del dinero: cobro que entra o devolución que sale.
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Add direction to dsg_bss_payment_movement',
        module: 'bookings',
        order: 52
    },

    async up(queryInterface, _sequelize, transaction) {
        const columns = await queryInterface.describeTable('dsg_bss_payment_movement');
        if (columns.direction) return;
        await queryInterface.addColumn('dsg_bss_payment_movement', 'direction', {
            type: DataTypes.STRING(3),
            allowNull: false,
            defaultValue: 'IN',
            comment: 'Dirección del dinero: IN (cobro) | OUT (devolución del sobrante)',
        }, { transaction });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.removeColumn('dsg_bss_payment_movement', 'direction', { transaction });
    }
};

module.exports = migration;
