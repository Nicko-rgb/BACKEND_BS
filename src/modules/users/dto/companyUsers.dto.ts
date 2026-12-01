import type { Company } from '../../companys/database/models';
import type { User } from '../database/models';

/**
 * Usuarios del tenant de la empresa, cada uno con sus asignaciones dentro de ella (la empresa
 * y sus sucursales visibles), marcadas como `company` o `sucursal`.
 */
export const toCompanyAssignmentsDto = (company: Company, users: User[], assignments: { entityId: number; userId: number }[]) => {
    const entities = new Map([company, ...(company.subsidiaries ?? [])].map((entity) => [Number(entity.company_id), entity]));

    return users.map((user) => {
        const country = user.country ?? null;
        return {
            publicId: user.public_id,
            firstName: user.first_name,
            lastName: user.last_name,
            email: user.email,
            phone: user.phone ?? null,
            role: user.roleRef?.key ?? '',
            documentType: user.document_type ?? null,
            documentNumber: user.document_number ?? null,
            dateBirth: user.date_birth ?? null,
            country: country ? {
                id: Number(country.country_id),
                name: country.country,
                flagUrl: country.flag_url,
                phoneCode: country.phone_code,
            } : null,
            assignments: assignments
                .filter((assignment) => assignment.userId === Number(user.user_id) && entities.has(assignment.entityId))
                .map((assignment) => {
                    const entity = entities.get(assignment.entityId)!;
                    return {
                        publicId: entity.public_id,
                        name: entity.name,
                        entity: entity.company_id === company.company_id ? 'company' as const : 'sucursal' as const,
                    };
                }),
        };
    });
};
