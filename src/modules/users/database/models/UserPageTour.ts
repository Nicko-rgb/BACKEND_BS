/**
 * Tour completado por usuario y página: un registro por (user_id, page_key).
 * Sin registro, el usuario todavía no completó el tour de esa página.
 */
import { DataTypes, Model, InferAttributes, InferCreationAttributes, CreationOptional } from 'sequelize';
import sequelize from '../../../../config/db';
import type { User } from './User';

export class UserPageTour extends Model<InferAttributes<UserPageTour>, InferCreationAttributes<UserPageTour>> {
    declare user_id: number;
    declare page_key: string;
    declare completed: CreationOptional<boolean>;
}

UserPageTour.init({
    user_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        primaryKey: true,
        references: { model: 'dsg_bss_user', key: 'user_id' },
        comment: 'FK al usuario dueño del registro',
    },
    page_key: {
        type: DataTypes.STRING(100),
        allowNull: false,
        primaryKey: true,
        comment: 'Identificador de la página del admin (page_company, page_reservas, etc.)',
    },
    completed: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        comment: 'Tour de la página completado por el usuario',
    },
}, {
    sequelize,
    tableName: 'dsg_bss_user_page_tour',
    timestamps: false,
    indexes: [
        { fields: ['user_id'], name: 'idx_user_page_tour_user_id' },
    ],
});

export function associateUserPageTour(models: { User: typeof User }): void {
    UserPageTour.belongsTo(models.User, { foreignKey: 'user_id', as: 'user' });
}
