/**
 * Baseline: crear tabla dsg_bss_user
 * Usuarios del sistema con autenticación local y social, perfil y borrado lógico. `role_id` (FK a
 * dsg_bss_role, creada en 011_baseline_role.ts — por eso corre antes, order 11
 * < 12) es la fuente de verdad para permisos/menú/scope de cada usuario, ver
 * authorizationResolver.ts.
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_user',
        module: 'users',
        order: 12
    },

    async up(queryInterface, sequelize, transaction) {
        const [rows]: any = await sequelize.query(
            `SELECT to_regclass('public.dsg_bss_user') IS NOT NULL AS exists`, { transaction }
        );
        if (rows[0].exists) {
            console.log('    ⏭️  dsg_bss_user ya existe — baseline registrado');
            return;
        }

        await queryInterface.createTable('dsg_bss_user', {
            user_id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
            public_id: { type: DataTypes.UUID, allowNull: false, unique: true, comment: 'Identificador público único por fila — lo único expuesto en URLs' },
            first_name: { type: DataTypes.STRING(100), allowNull: false },
            last_name: { type: DataTypes.STRING(100), allowNull: false },
            email: { type: DataTypes.STRING(100), allowNull: true, comment: 'Único entre los no eliminados (unique_user_email_active)' },
            password: { type: DataTypes.STRING(255), allowNull: true },
            password_changed_at: { type: DataTypes.DATE, allowNull: true },
            social_id: { type: DataTypes.STRING(255), allowNull: true },
            social_provider: { type: DataTypes.STRING(50), allowNull: true },
            role_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_role', key: 'role_id' },
                onUpdate: 'CASCADE',
                onDelete: 'RESTRICT'
            },
            country_id: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_country', key: 'country_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL',
                comment: 'País del usuario'
            },
            date_birth: { type: DataTypes.DATEONLY, allowNull: true, comment: 'Fecha de nacimiento' },
            gender: { type: DataTypes.ENUM('MALE', 'FEMALE', 'OTHER', 'NOT_SPECIFIED'), allowNull: true, comment: 'Género del usuario' },
            document_type: { type: DataTypes.ENUM('IDENTITY_CARD', 'PASSPORT', 'LICENSE', 'OTHER'), allowNull: true, comment: 'Tipo de documento de identidad' },
            document_number: { type: DataTypes.STRING(50), allowNull: true, comment: 'Número del documento de identidad' },
            phone: { type: DataTypes.STRING(20), allowNull: true, comment: 'Número de teléfono del usuario' },
            ubigeo_id: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_ubigeo', key: 'ubigeo_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL',
                comment: 'Ubigeo de residencia'
            },
            preferences: { type: DataTypes.JSONB, allowNull: true, comment: 'Preferencias de notificaciones, privacidad y pantalla' },
            default_payment_type_id: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_payment_types', key: 'payment_type_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL',
                comment: 'Tipo de pago preferido del usuario'
            },
            source_from: { type: DataTypes.STRING(50), allowNull: true, comment: 'Origen del registro (web, admin, booking, etc.)' },
            tenant_id: { type: DataTypes.UUID, allowNull: true, comment: 'Tenant al que pertenece — null en system y cliente' },
            is_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
            user_create: {
                type: DataTypes.BIGINT,
                allowNull: true,
                references: { model: 'dsg_bss_user', key: 'user_id' },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL'
            },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
            deleted_at: { type: DataTypes.DATE, allowNull: true, comment: 'Borrado lógico — la fila se conserva para sus FK' }
        }, { transaction });

        await queryInterface.addIndex('dsg_bss_user', ['social_provider', 'social_id'], { transaction, name: 'idx_user_social_provider_id' });
        await queryInterface.addIndex('dsg_bss_user', ['public_id'], { transaction, unique: true, name: 'unique_user_public_id' });
        await queryInterface.addIndex('dsg_bss_user', ['is_enabled'], { transaction, name: 'idx_user_is_enabled' });
        await queryInterface.addIndex('dsg_bss_user', ['role_id'], { transaction, name: 'idx_user_role_id' });
        await queryInterface.addIndex('dsg_bss_user', ['country_id'], { transaction, name: 'idx_user_country_id' });
        await queryInterface.addIndex('dsg_bss_user', ['document_number'], { transaction, name: 'idx_user_document_number' });
        await queryInterface.addIndex('dsg_bss_user', ['tenant_id'], { transaction, name: 'idx_user_tenant' });
        await queryInterface.addIndex('dsg_bss_user', ['deleted_at'], { transaction, name: 'idx_user_deleted_at' });
        // Correo único sin distinguir mayúsculas, solo entre usuarios no eliminados.
        await sequelize.query(
            'CREATE UNIQUE INDEX unique_user_email_active ON dsg_bss_user (lower(email)) WHERE deleted_at IS NULL',
            { transaction }
        );
    },

    async down(queryInterface, sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_user', { transaction });
        await sequelize.query('DROP TYPE IF EXISTS "enum_dsg_bss_user_gender"', { transaction });
        await sequelize.query('DROP TYPE IF EXISTS "enum_dsg_bss_user_document_type"', { transaction });
    }
};

module.exports = migration;
