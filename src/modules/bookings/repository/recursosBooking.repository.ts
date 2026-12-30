import { Op } from 'sequelize';
import { Booking, BookingHold } from '../database/models';
import { OCCUPYING_BOOKING_STATUSES } from '../interfaces/booking.interface';

// Reservas del espacio que ocupan horario entre dos fechas.
export const findActiveBookings = (spaceId: number, startDate: string, endDate: string) => Booking.findAll({
    where: {
        space_id: spaceId,
        booking_date: { [Op.between]: [startDate, endDate] },
        status: { [Op.in]: [...OCCUPYING_BOOKING_STATUSES] },
    },
    attributes: ['booking_date', 'start_time', 'end_time', 'status'],
    order: [['booking_date', 'ASC'], ['start_time', 'ASC']],
});

// Holds sin vencer del espacio entre dos fechas.
export const findActiveHolds = (spaceId: number, startDate: string, endDate: string) => BookingHold.findAll({
    where: {
        space_id: spaceId,
        booking_date: { [Op.between]: [startDate, endDate] },
        status: 'ACTIVE',
        expires_at: { [Op.gt]: new Date() },
    },
    attributes: ['booking_date', 'start_time', 'end_time', 'expires_at', 'user_id'],
    order: [['booking_date', 'ASC'], ['start_time', 'ASC']],
});
