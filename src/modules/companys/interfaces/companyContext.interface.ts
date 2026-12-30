/** Proyección mínima de los registros usados para construir el contexto del login. */
export interface ContextCountryRecord {
    country_id: number;
    country: string;
    iso_country: string;
    iso_currency: string;
    currency: string;
    currency_simbol: string;
}

export type ContextCompanyStatus = 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';

export interface ContextCompanyRecord {
    company_id: number;
    parent_company_id: number | null;
    owner_user_id?: number | null;
    public_id: string;
    name: string;
    country_id: number;
    address: string;
    status?: ContextCompanyStatus | null;
    country?: ContextCountryRecord | null;
}

export interface ContextSpaceRecord {
    sucursal_id: number;
    public_id: string;
    name: string;
}

/** Formato de salida del contexto de empresa — única fuente de verdad para el front. */
export interface CompanyContextSucursalOut {
    publicId: string;
    name: string;
    countryId: number;
    address: string;
    status: ContextCompanyStatus | null;
    openTime: string | null;
    closeTime: string | null;
    /** Porcentaje mínimo del primer adelanto; null = sin mínimo. */
    minDepositPercent: number | null;
    access: boolean;
    currency: {
        code: string;
        name: string;
        symbol: string;
    } | null;
    spaces: Array<{
        publicId: string;
        name: string;
        access: boolean;
    }>;
}

export interface CompanyContextCompanyOut {
    publicId: string;
    name: string;
    countryId: number;
    access: boolean;
    isPrimary: boolean;
    sucursales: CompanyContextSucursalOut[];
}

export interface CompanyContextTreeOut {
    tenantId: string;
    /** El usuario es el dueño del tenant — puede reasignarse a cualquier entidad del árbol. */
    isOwner: boolean;
    companies: CompanyContextCompanyOut[];
    loadedAt: string;
}
