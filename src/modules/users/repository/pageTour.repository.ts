import { UserPageTour } from '../database/models';

export const existsByUserAndKey = async (userId: number, pageKey: string): Promise<boolean> => {
    const count = await UserPageTour.count({ where: { user_id: userId, page_key: pageKey, completed: true } });
    return count > 0;
};

// Registra el tour como completado; si ya existe, lo marca completado de nuevo.
export const create = async (userId: number, pageKey: string): Promise<void> => {
    await UserPageTour.upsert({ user_id: userId, page_key: pageKey, completed: true });
};
