// Agrega a dsg_bss_configuration el porcentaje mínimo de adelanto para reservas del portal.
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Add min_deposit_percent to dsg_bss_configuration',
        module: 'companys',
        order: 50
    },

    async up(queryInterface, _sequelize, transaction) {
        const columns = await queryInterface.describeTable('dsg_bss_configuration');
        if (columns.min_deposit_percent) return;
        await queryInterface.addColumn('dsg_bss_configuration', 'min_deposit_percent', {
            type: DataTypes.SMALLINT,
            allowNull: true,
            comment: 'Porcentaje mínimo de adelanto (1-99) para reservas del portal; NULL = solo pago completo',
        }, { transaction });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.removeColumn('dsg_bss_configuration', 'min_deposit_percent', { transaction });
    }
};

module.exports = migration;
