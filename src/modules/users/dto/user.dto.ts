import type { User } from '../database/models';

export const toUserDetailDto = (user: User) => ({
    publicId: user.public_id,
    firstName: user.first_name,
    lastName: user.last_name,
    email: user.email,
    role: user.roleRef?.key ?? null,
    roleLabel: user.roleRef?.label ?? null,
    roleId: user.role_id,
    isEnabled: user.is_enabled,
    phone: user.phone ?? null,
    countryId: user.country_id ?? null,
    documentType: user.document_type ?? null,
    documentNumber: user.document_number ?? null,
    dateBirth: user.date_birth ?? null,
});

export const toPageTourDto = (pageKey: string, completed: boolean) => ({ pageKey, completed });
