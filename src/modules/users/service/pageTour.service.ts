import * as PageTourRepository from '../repository/pageTour.repository';

export const isCompleted = async (userId: number, pageKey: string) => {
    return PageTourRepository.existsByUserAndKey(userId, pageKey);
};

export const complete = async (userId: number, pageKey: string) => {
    await PageTourRepository.create(userId, pageKey);
};
