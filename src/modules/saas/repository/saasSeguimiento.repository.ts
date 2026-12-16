import { SaaSSeguimiento } from '../database/models';
import type { CreationAttributes } from 'sequelize';

// Crea o actualiza el seguimiento del checkout por su lead_uuid.
export const upsertByLeadUuid = async (data: CreationAttributes<SaaSSeguimiento>) => {
    const [lead] = await SaaSSeguimiento.upsert(data, { conflictFields: ['lead_uuid'] });
    return lead;
};
