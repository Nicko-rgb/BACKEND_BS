/**
 * Tipos de dominio del perfil de usuario — capa de contratos del módulo `users`.
 *
 * Viven acá (y no en `database/models/User.ts`) para que otros módulos
 * consuman el enum sin depender del modelo Sequelize: el modelo importa
 * desde acá, nunca al revés. Espeja los ENUM de dsg_bss_user.
 */

// Género del usuario — columna `gender` de dsg_bss_user.
export type Gender = 'MALE' | 'FEMALE' | 'OTHER' | 'NOT_SPECIFIED';

// Tipo de documento de identidad — columna `document_type` de dsg_bss_user.
export type DocumentType = 'IDENTITY_CARD' | 'PASSPORT' | 'LICENSE' | 'OTHER';
