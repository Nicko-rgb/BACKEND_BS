/**
 * Baseline: crear tabla dsg_bss_user_sucursal
 * Asignación usuario ↔ sucursal, con su tenant.
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_user_sucursal',
        module: 'users',
        order: 25
    },

    async up(queryInterface, _sequelize, transaction) {
        await queryInterface.createTable('dsg_bss_user_sucursal', {
            user_sucursal_id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
            user_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            sucursal_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_company', key: 'company_id' },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            tenant_id: { type: DataTypes.UUID, allowNull: false },
            created_by: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL'
            },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
        }, { transaction });

        await queryInterface.addIndex('dsg_bss_user_sucursal', ['user_id', 'sucursal_id'], { transaction, unique: true, name: 'unique_user_sucursal' });
        await queryInterface.addIndex('dsg_bss_user_sucursal', ['user_id'], { transaction, name: 'idx_user_sucursal_user' });
        await queryInterface.addIndex('dsg_bss_user_sucursal', ['sucursal_id'], { transaction, name: 'idx_user_sucursal_sucursal' });
        await queryInterface.addIndex('dsg_bss_user_sucursal', ['tenant_id'], { transaction, name: 'idx_user_sucursal_tenant' });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_user_sucursal', { transaction });
    }
};

module.exports = migration;
