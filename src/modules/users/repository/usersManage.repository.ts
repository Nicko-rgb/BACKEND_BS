
// Repositorio de usuarios, administracion de usuarios

import { Op, col, fn, where } from "sequelize"
import { User } from "../database/models";
import { toSequelizePagination } from "../../../shared/utils/paginate";
import type { ListUsersQuery } from "../interfaces/usersManage.interface";

export const findAllList = async({page, limit, search, countryId}: ListUsersQuery) => {
    const fullName = fn("concat", col("first_name"), " ", col("last_name"));

    return User.findAndCountAll({
        where: {
            ...(countryId ? { country_id: countryId } : {}),
            ...(search ? { [Op.and]: where(fullName, {[Op.iLike]: `%${search}%`}) } : {}),
        },
        include: [{ association: 'country'}, { association: 'roleRef'}],
        order: [['created_at', 'DESC'], ['user_id', 'DESC']],
        ...toSequelizePagination({page, limit}),
    })
}

// Usuario con su país, su rol y quien lo registró.
export const findByPublicIdWithCreator = async (publicId: string) => {
    return User.findOne({
        where: { public_id: publicId },
        include: [
            { association: 'country' },
            { association: 'roleRef' },
            { association: 'creator', attributes: ['public_id', 'first_name', 'last_name', 'email'] },
        ],
    });
};
