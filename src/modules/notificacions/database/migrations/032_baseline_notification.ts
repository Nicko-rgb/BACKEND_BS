/**
 * Baseline: crear tabla dsg_bss_notification
 * Notificaciones del sistema a usuarios (in-app, email, SMS, push).
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_notification',
        module: 'notificacions',
        order: 32
    },

    async up(queryInterface, sequelize, transaction) {
        const [rows]: any = await sequelize.query(
            `SELECT to_regclass('public.dsg_bss_notification') IS NOT NULL AS exists`, { transaction }
        );
        if (rows[0].exists) {
            console.log('    ⏭️  dsg_bss_notification ya existe — baseline registrado');
            return;
        }

        await queryInterface.createTable('dsg_bss_notification', {
            notification_id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
            client_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            company_id: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_company', key: 'company_id' },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            tenant_id: { type: DataTypes.UUID, allowNull: true },
            title: { type: DataTypes.STRING(255), allowNull: false },
            message: { type: DataTypes.TEXT, allowNull: false },
            // VARCHAR y no ENUM: los valores válidos los define el tipo NotificationType del
            // modelo, así un tipo nuevo no necesita migración.
            notification_type: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'GENERAL' },
            priority: {
                type: DataTypes.ENUM('LOW', 'NORMAL', 'HIGH', 'URGENT'),
                allowNull: false,
                defaultValue: 'NORMAL'
            },
            channel: {
                type: DataTypes.ENUM('IN_APP', 'EMAIL', 'SMS', 'PUSH', 'WHATSAPP'),
                allowNull: false,
                defaultValue: 'IN_APP'
            },
            read_status: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
            read_at: { type: DataTypes.DATE, allowNull: true },
            sent_at: { type: DataTypes.DATE, allowNull: true },
            scheduled_for: { type: DataTypes.DATE, allowNull: true },
            expires_at: { type: DataTypes.DATE, allowNull: true },
            // VARCHAR: los valores válidos los define el tipo RelatedEntityType del modelo.
            related_entity_type: { type: DataTypes.STRING(50), allowNull: true },
            related_entity_id: { type: DataTypes.BIGINT, allowNull: true },
            action_url: { type: DataTypes.STRING(500), allowNull: true },
            action_text: { type: DataTypes.STRING(100), allowNull: true },
            delivery_status: {
                type: DataTypes.ENUM('PENDING', 'SENT', 'DELIVERED', 'FAILED', 'BOUNCED'),
                allowNull: false,
                defaultValue: 'PENDING'
            },
            delivery_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
            metadata: { type: DataTypes.JSONB, allowNull: true },
            user_create: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            },
            user_update: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL'
            },
            created_at: { type: DataTypes.DATE, allowNull: true },
            updated_at: { type: DataTypes.DATE, allowNull: true }
        }, { transaction });

        await queryInterface.addIndex('dsg_bss_notification', ['client_id'], { transaction, name: 'idx_notification_client' });
        await queryInterface.addIndex('dsg_bss_notification', ['company_id'], { transaction, name: 'idx_notification_company' });
        await queryInterface.addIndex('dsg_bss_notification', ['notification_type'], { transaction, name: 'idx_notification_type' });
        await queryInterface.addIndex('dsg_bss_notification', ['delivery_status'], { transaction, name: 'idx_notification_status' });
        await queryInterface.addIndex('dsg_bss_notification', ['client_id', 'read_status'], { transaction, name: 'idx_notification_read' });
        await queryInterface.addIndex('dsg_bss_notification', ['scheduled_for'], { transaction, name: 'idx_notification_scheduled' });
        await queryInterface.addIndex('dsg_bss_notification', ['tenant_id'], { transaction, name: 'idx_notification_tenant' });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_notification', { transaction });
    }
};

module.exports = migration;
