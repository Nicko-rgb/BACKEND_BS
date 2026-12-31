/**
 * Booking - Gestión de reservas deportivas
 *
 * Almacena información de las reservas realizadas por los usuarios
 * para espacios deportivos específicos. Incluye detalles de fecha, hora,
 * estado de la reserva y el pago (recibo) al que pertenece.
 */
import { DataTypes, Model, InferAttributes, InferCreationAttributes, CreationOptional, NonAttribute } from 'sequelize';
import sequelize from '../../../../config/db';
import { idPublicId } from '../../../../shared/utils/ids';
import type { Space, Rating } from '../../../companys/database/models';
import type { User } from '../../../users/database/models';
import type { PaymentBooking } from './PaymentBooking';
import type { BookingStatus } from '../../interfaces/booking.interface';

export class Booking extends Model<InferAttributes<Booking>, InferCreationAttributes<Booking>> {
    declare booking_id: CreationOptional<number>;
    declare public_id: CreationOptional<string>;
    declare payment_id: number;
    declare space_id: number;
    declare booking_date: string;
    declare start_time: string;
    declare end_time: string;
    declare status: CreationOptional<BookingStatus>;
    declare total_amount: string;
    declare notes: string | null;
    declare cancellation_reason: string | null;
    declare user_update: number | null;
    declare readonly created_at: CreationOptional<Date>;
    declare readonly updated_at: CreationOptional<Date>;
    declare payment?: NonAttribute<PaymentBooking>;
    declare space?: NonAttribute<Space>;
    declare updater?: NonAttribute<User>;
}

Booking.init({
    booking_id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        comment: 'Identificador único de la reserva'
    },
    public_id: {
        type: DataTypes.UUID,
        allowNull: false,
        defaultValue: () => idPublicId(),
        comment: 'Identificador público único por fila — lo único expuesto en URLs'
    },
    payment_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        comment: 'Pago (recibo) al que pertenece la reserva — un pago agrupa una o varias reservas',
        references: { model: 'dsg_bss_payment_booking', key: 'payment_id' }
    },
    space_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        comment: 'Referencia al espacio deportivo reservado',
        references: { model: 'dsg_bss_space', key: 'space_id' }
    },
    booking_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        comment: 'Fecha de la reserva (YYYY-MM-DD)'
    },
    start_time: {
        type: DataTypes.TIME,
        allowNull: false,
        comment: 'Hora de inicio de la reserva (HH:MM:SS)'
    },
    end_time: {
        type: DataTypes.TIME,
        allowNull: false,
        comment: 'Hora de finalización de la reserva (HH:MM:SS)'
    },
    status: {
        type: DataTypes.ENUM('PENDING', 'CONFIRMED', 'RESCHEDULED', 'CANCELED', 'COMPLETED', 'NO_SHOW', 'REJECTED'),
        defaultValue: 'PENDING',
        comment: 'Estado actual de la reserva'
    },
    total_amount: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        comment: 'Precio del bloque reservado'
    },
    notes: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Notas adicionales de la reserva'
    },
    cancellation_reason: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Razón de cancelación si aplica'
    },
    user_update: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'Usuario que hizo el último cambio en la reserva',
        references: { model: 'dsg_bss_user', key: 'user_id' }
    },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, {
    sequelize,
    tableName: 'dsg_bss_booking',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    comment: 'Tabla que almacena las reservas de espacios deportivos',
    indexes: [
        // Query más crítica: disponibilidad por espacio/fecha (checkOverlap + findBySpaceAndDate)
        { name: 'idx_booking_space_date_status', fields: ['space_id', 'booking_date', 'status'] },
        // checkOverlap de intervalos de tiempo: busca CONFIRMED que se solapen
        { name: 'idx_booking_space_time_range', fields: ['space_id', 'booking_date', 'start_time', 'end_time'] },
        { name: 'unique_booking_public_id', unique: true, fields: ['public_id'] },
        // Lookup pago → reservas asociadas (PaymentBooking join frecuente)
        { name: 'idx_booking_payment', fields: ['payment_id'] }
    ]
});

export function associateBooking(models: {
    Space: typeof Space;
    PaymentBooking: typeof PaymentBooking;
    Rating: typeof Rating;
    User: typeof User;
}): void {
    Booking.belongsTo(models.Space, { foreignKey: 'space_id', as: 'space' });
    Booking.belongsTo(models.PaymentBooking, { foreignKey: 'payment_id', as: 'payment' });
    Booking.hasOne(models.Rating, { foreignKey: 'booking_id', as: 'rating' });
    Booking.belongsTo(models.User, { foreignKey: 'user_update', as: 'updater' });
}
