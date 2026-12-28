import type { BusinessHour, PaymentAccount, Space } from '../../companys/database/models';
import type { PaymentType } from '../../system/database/models';
import type { Booking, BookingHold } from '../database/models';

// Espacio publicado con los bloques de horario de toda su semana.
export interface SpaceSchedule {
    space: Space;
    hours: BusinessHour[];
}

// Franjas ocupadas del espacio en un rango de fechas: reservas vigentes y holds activos.
export interface SpaceOccupancy {
    bookings: Booking[];
    holds: BookingHold[];
    userId: number | null;
}

// Método con el que cobra la sucursal: cuenta manual, public key de Mercado Pago o efectivo (ambas null).
export interface PaymentMethod {
    type: PaymentType;
    account: PaymentAccount | null;
    publicKey: string | null;
}

export interface OccupancyQuery {
    startDate: string;
    endDate: string;
}

/** Ocupación del panel: `showAll` incluye también las reservas canceladas y rechazadas. */
export interface AdminOccupancyQuery extends OccupancyQuery {
    showAll: boolean;
}
