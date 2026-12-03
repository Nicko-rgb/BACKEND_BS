
import type { PaginationQuery } from '../../../shared/types/pagination';
import type { DocumentType } from './user.interface';
import type { Company } from '../../companys/database/models';
import type { User } from '../database/models';

export interface ListUsersQuery extends PaginationQuery {
    search?: string;
    countryId?: number;
}

export interface CreateSystemUserInput {
    first_name: string;
    last_name: string;
    email: string;
    password: string;
    phone: string;
    country_id: number;
    document_type: DocumentType;
    document_number: string;
    date_birth?: string | null;
}

export interface UserTreeSucursal {
    sucursal: Company;
    assignedAt: Date | null;
}

export interface UserTreeCompany {
    company: Company;
    /** null cuando el usuario solo tiene sucursales de esta empresa. */
    assignedAt: Date | null;
    sucursales: UserTreeSucursal[];
}

export interface UserTree {
    user: User;
    companies: UserTreeCompany[];
}

export type UpdateUserInput = Omit<CreateSystemUserInput, 'password'>;
