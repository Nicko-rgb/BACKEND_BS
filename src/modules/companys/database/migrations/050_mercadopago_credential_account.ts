/**
 * Agrega a dsg_bss_mercadopago_credential el titular y el correo de la cuenta conectada.
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const TABLE = 'dsg_bss_mercadopago_credential';

const migration: MigrationFile = {
    meta: {
        description: 'Add account name and email to dsg_bss_mercadopago_credential',
        module: 'companys',
        order: 50
    },

    async up(queryInterface, _sequelize, transaction) {
        await queryInterface.addColumn(TABLE, 'mp_account_name', { type: DataTypes.STRING(150), allowNull: true }, { transaction });
        await queryInterface.addColumn(TABLE, 'mp_account_email', { type: DataTypes.STRING(255), allowNull: true }, { transaction });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.removeColumn(TABLE, 'mp_account_email', { transaction });
        await queryInterface.removeColumn(TABLE, 'mp_account_name', { transaction });
    }
};

module.exports = migration;
