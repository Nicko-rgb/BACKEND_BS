import { Op, col, fn, where } from 'sequelize';
import { User } from '../database/models';
import { toSequelizePagination } from '../../../shared/utils/paginate';
import type { UserListFilters } from '../interfaces/usersManage.interface';

// Lista paginada de usuarios con su país y su rol; `tenantId`/`userIds` acotan el alcance.
export const findAllList = async ({ page, limit, search, countryId, tenantId, userIds }: UserListFilters) => {
    const fullName = fn('concat', col('first_name'), ' ', col('last_name'));

    return User.findAndCountAll({
        where: {
            ...(tenantId ? { tenant_id: tenantId } : {}),
            ...(userIds ? { user_id: { [Op.in]: userIds } } : {}),
            ...(countryId ? { country_id: countryId } : {}),
            ...(search ? { [Op.and]: where(fullName, { [Op.iLike]: `%${search}%` }) } : {}),
        },
        include: [{ association: 'country' }, { association: 'roleRef' }],
        order: [['created_at', 'DESC'], ['user_id', 'DESC']],
        ...toSequelizePagination({ page, limit }),
    });
};

// Usuario con su país, su rol y quien lo registró.
export const findByPublicIdWithCreator = async (publicId: string) => {
    return User.findOne({
        where: { public_id: publicId },
        include: [
            { association: 'country' },
            { association: 'roleRef' },
            { association: 'creator', attributes: ['public_id', 'first_name', 'last_name', 'email'], paranoid: false },
        ],
    });
};
