import type { PaginationQuery } from '../../../shared/types/pagination';
import type { DocumentType } from './user.interface';
import type { Company } from '../../companys/database/models';
import type { User } from '../database/models';

export interface ListUsersQuery extends PaginationQuery {
    search?: string;
    countryId?: number;
    tenantId?: string;
}

export interface UserListFilters extends ListUsersQuery {
    userIds?: number[];
}

export interface UserPersonInput {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    country_id: number;
    document_type: DocumentType;
    document_number: string;
    date_birth?: string | null;
}

export interface CreateUserInput extends UserPersonInput {
    password: string;
    role_id: number;
    /** public_id de las empresas y sucursales asignadas. */
    entities: string[];
}

export interface UpdateUserInput extends UserPersonInput {
    entities?: string[];
}

export interface ManagedUserRow {
    user: User;
    canManage: boolean;
    canDelete: boolean;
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

export interface UserDetail extends ManagedUserRow {
    companies: UserTreeCompany[];
}

export interface AssignableEntity {
    company: Company;
    /** false cuando la empresa solo agrupa sucursales asignables. */
    selectable: boolean;
    sucursales: Company[];
}
