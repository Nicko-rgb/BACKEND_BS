/**
 * Baseline: crear tabla dsg_bss_saas_subscriptions
 * Sin company_id — esa relación vive 100% en dsg_bss_saas_subscription_company
 * (soporta que una suscripción cubra más de una empresa raíz, plan "Multi Empresa").
 */
import { DataTypes } from 'sequelize';
import type { MigrationFile } from '../../../../../scripts/migrationRunner';

const migration: MigrationFile = {
    meta: {
        description: 'Baseline: create dsg_bss_saas_subscriptions',
        module: 'saas',
        order: 28
    },

    async up(queryInterface, _sequelize, transaction) {
        await queryInterface.createTable('dsg_bss_saas_subscriptions', {
            subscription_id: {
                type: DataTypes.BIGINT,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false
            },
            public_id: {
                type: DataTypes.UUID,
                allowNull: false,
                unique: true,
                comment: 'Identificador público único por fila — se expone a MercadoPago (external_reference) y al frontend'
            },
            plan_id: {
                type: DataTypes.BIGINT,
                allowNull: false,
                references: { model: 'dsg_bss_saas_plans', key: 'plan_id' },
                onUpdate: 'CASCADE'
            },
            billing_period: {
                type: DataTypes.STRING(10),
                allowNull: true
            },
            status: {
                type: DataTypes.STRING(30),
                allowNull: false,
                defaultValue: 'PENDING',
                comment: 'PENDING, ACTIVE, PAST_DUE, CANCELED, INCOMPLETE'
            },
            is_effective: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
                comment: 'Si la suscripción aún está vigente'
            },
            current_period_start: {
                type: DataTypes.DATE,
                allowNull: true
            },
            current_period_end: {
                type: DataTypes.DATE,
                allowNull: true,
                comment: 'Fecha de vencimiento del mes/año pagado'
            },
            cancel_at_period_end: {
                type: DataTypes.BOOLEAN,
                defaultValue: false,
                comment: 'Si el usuario canceló, pero puede usarlo hasta fin de mes'
            },
            gateway: {
                type: DataTypes.STRING(30),
                allowNull: false,
                defaultValue: 'STRIPE',
                comment: "'STRIPE' | 'MERCADOPAGO'"
            },
            gateway_payment_id: {
                type: DataTypes.STRING(100),
                allowNull: true,
                comment: 'ID del último pago aprobado en la pasarela'
            },
            gateway_subscription_id: {
                type: DataTypes.STRING(100),
                allowNull: true,
                comment: 'ID de la suscripción recurrente en la pasarela'
            },
            gateway_payer_email: {
                type: DataTypes.STRING(100),
                allowNull: true,
                comment: 'Email del pagador registrado en la pasarela'
            },
            payment_link_expires_at: {
                type: DataTypes.DATE,
                allowNull: true,
                comment: 'Vencimiento del link de pago pendiente; null si ya se pagó o se invalidó'
            },
            gateway_card_brand: {
                type: DataTypes.STRING(30),
                allowNull: true,
                comment: 'Marca de la tarjeta (payment_method_id: visa, master...)'
            },
            gateway_card_type: {
                type: DataTypes.STRING(30),
                allowNull: true,
                comment: 'Tipo de tarjeta (credit_card, debit_card, prepaid_card)'
            },
            gateway_card_last_four: {
                type: DataTypes.STRING(4),
                allowNull: true,
                comment: 'Últimos 4 dígitos de la tarjeta'
            },
            lead_uuid: {
                type: DataTypes.UUID,
                allowNull: true,
                comment: 'lead_uuid del seguimiento de checkout — sobrevive hasta que el webhook confirma el pago'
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

        await queryInterface.addIndex('dsg_bss_saas_subscriptions', ['public_id'], { transaction, unique: true, name: 'unique_saas_subscription_public_id' });
        // El webhook busca la suscripción por su id en la pasarela.
        await queryInterface.addIndex('dsg_bss_saas_subscriptions', ['gateway_subscription_id'], { transaction,
            name: 'idx_saas_sub_gateway_subscription_id'
        });
    },

    async down(queryInterface, _sequelize, transaction) {
        await queryInterface.dropTable('dsg_bss_saas_subscriptions', { transaction });
    }
};

module.exports = migration;
