import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: { description: 'Tenant al que pertenece el usuario (super_admin, administrador, empleado)', module: 'users', order: 56 },
    async up(queryInterface, _sequelize, transaction) {
        await queryInterface.addColumn('dsg_bss_user', 'tenant_id', {
            type: DataTypes.UUID,
            allowNull: true,
            comment: 'Tenant al que pertenece — null en system y cliente',
        }, { transaction });
        await queryInterface.addIndex('dsg_bss_user', ['tenant_id'], { name: 'idx_user_tenant', transaction });
    },
    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.removeIndex('dsg_bss_user', 'idx_user_tenant', { transaction });
        await queryInterface.removeColumn('dsg_bss_user', 'tenant_id', { transaction });
    },
};
module.exports = migration;
