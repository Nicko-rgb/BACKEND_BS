/**
 * Baseline: crear tabla dsg_bss_saas_plans
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_saas_plans',
        module: 'saas',
        order: 27
    },

    async up(queryInterface, _sequelize, transaction) {
        await queryInterface.createTable('dsg_bss_saas_plans', {
            plan_id: {
                type: DataTypes.BIGINT,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false
            },
            public_id: {
                type: DataTypes.UUID,
                allowNull: false,
                unique: true,
                comment: 'Identificador público único por fila — lo único expuesto en URLs'
            },
            name: {
                type: DataTypes.STRING(100),
                allowNull: false
            },
            code: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true,
                comment: 'Código interno como BASIC, PRO, ENTERPRISE'
            },
            price_monthly: {
                type: DataTypes.DECIMAL(10, 2),
                allowNull: false
            },
            price_yearly: {
                type: DataTypes.DECIMAL(10, 2),
                allowNull: false
            },
            max_subsidiaries: {
                type: DataTypes.INTEGER,
                allowNull: true,
                comment: 'Límite de sucursales. NULL = ilimitado'
            },
            max_spaces: {
                type: DataTypes.INTEGER,
                allowNull: true,
                comment: 'Límite de canchas por sucursal. NULL = ilimitado'
            },
            max_users: {
                type: DataTypes.INTEGER,
                allowNull: true,
                comment: 'Límite de empleados. NULL = ilimitado'
            },
            max_invoices_monthly: {
                type: DataTypes.INTEGER,
                allowNull: true,
                defaultValue: 20,
                comment: 'Límite de facturas electrónicas por mes. NULL = ilimitado'
            },
            notifications_tier: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: 'basic',
                comment: "Nivel de automatización de notificaciones: 'basic' | 'automated' | 'full'"
            },
            has_advanced_reports: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
                comment: 'Si el plan incluye reportes avanzados, además de los básicos'
            },
            allows_multi_company: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
                comment: 'Si una suscripción de este plan puede cubrir más de una empresa raíz (ver SaaSSubscriptionCompany)'
            },
            features: {
                type: DataTypes.JSONB,
                allowNull: true,
                comment: 'Lista de características para mostrar en el frontend'
            },
            is_active: {
                type: DataTypes.BOOLEAN,
                defaultValue: true
            },
            created_at: {
                type: DataTypes.DATE,
                allowNull: false,
                defaultValue: DataTypes.NOW
            },
            updated_at: {
                type: DataTypes.DATE,
                allowNull: false,
                defaultValue: DataTypes.NOW
            }
        }, { transaction });

        await queryInterface.addIndex('dsg_bss_saas_plans', ['public_id'], { transaction, unique: true, name: 'unique_saas_plan_public_id' });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_saas_plans', { transaction });
    }
};

module.exports = migration;
