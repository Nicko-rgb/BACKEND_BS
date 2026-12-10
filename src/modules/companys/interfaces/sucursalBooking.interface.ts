import type { PaginationQuery } from '../../../shared/types/pagination';
import type { Company, Rating } from '../database/models';
import type { Media } from '../../system/database/models';

export interface SucursalBookingListQuery extends PaginationQuery {
    search?: string;
}

// Fila del listado del portal de reservas: sucursal publicada con lo que muestra su card.
export interface SucursalBookingRow {
    public_id: string;
    name: string;
    address: string;
    ubigeo_name: string | null;
    province_name: string | null;
    department_name: string | null;
    min_price: string | null;
    features: string | null;
    banner_url: string | null;
    iso_currency: string;
    currency: string;
    currency_simbol: string;
    sports: string[];
}

export interface SucursalRatingSummary {
    average: string | null;
    count: number;
}

// Detalle del portal: sucursal publicada con sus espacios activos, portada, valoración y reseñas aprobadas.
export interface SucursalBookingDetail {
    sucursal: Company;
    banner: Media | null;
    rating: SucursalRatingSummary;
    reviews: Rating[];
}
