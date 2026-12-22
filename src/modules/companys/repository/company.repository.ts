import { Op } from 'sequelize';
import type { CreationAttributes, InferAttributes, Transaction } from 'sequelize';
import { Company } from '../database/models';
import { toSequelizePagination } from '../../../shared/utils/paginate';
import type { PaginationQuery } from '../../../shared/types/pagination';

/**
 * Empresas principales (parent_company_id IS NULL — las sucursales no aparecen acá),
 * paginado, con su dueño (`owner`: dueño único del tenant, declarado en la empresa
 * primaria vía `Company.belongsTo(User, as: 'owner')`). Con `search`, filtra por
 * nombre o documento; con `countryId`/`isEnabled`, filtra exacto por país y estado.
 * Con `companyIds`, acota el resultado a esos ids. `distinct: true` evita que el
 * JOIN con userAssignments infle el `count`.
 */
export const findAllPrincipal = async (pagination: PaginationQuery, search?: string, companyIds?: number[], countryId?: number, isEnabled?: string, tenantId?: string) => {
    return Company.findAndCountAll({
        where: {
            parent_company_id: null,
            ...(companyIds ? { company_id: { [Op.in]: companyIds } } : {}),
            ...(countryId ? { country_id: countryId } : {}),
            ...(isEnabled ? { is_enabled: isEnabled } : {}),
            ...(tenantId ? { tenant_id: tenantId } : {}),
            ...(search ? {
                [Op.or]: [
                    { name: { [Op.iLike]: `%${search}%` } },
                    { document: { [Op.iLike]: `%${search}%` } },
                ],
            } : {}),
        },
        include: [
            { association: 'country' },
            { association: 'owner', include: [{ association: 'country' }] },
        ],
        order: [['created_at', 'DESC']],
        distinct: true,
        ...toSequelizePagination(pagination),
    });
};

// Ids de las sucursales (parent_company_id) hijas de las empresas dadas — usado por
// authorizationResolver para expandir el scope de super_admin en caliente en cada request.
export const findSucursalIdsByParentIds = async (parentIds: number[], transaction?: Transaction): Promise<number[]> => {
    if (parentIds.length === 0) return [];

    const sucursales = await Company.findAll({
        where: { parent_company_id: { [Op.in]: parentIds } },
        attributes: ['company_id'],
        transaction,
    });

    // company_id es BIGINT — Sequelize lo devuelve como string, se normaliza a number
    // (ver mismo criterio en userCompany.repository.ts).
    return sucursales.map(s => Number(s.company_id));
};

// Empresa padre por documento — usado para bloquear un alta con RUC ya registrado (las
// sucursales heredan el documento de su empresa padre, por eso el filtro por parent_company_id).
export const findByDocument = async (document: string) => {
    return Company.findOne({ where: { document, parent_company_id: null } });
};

// Cuántas sucursales tiene ya una empresa — usado por sucursal.service.ts::register para
// validar contra `max_subsidiaries` del plan antes de crear una más (ver saas/service/planLimits.service.ts).
export const countSucursalesByParentId = async (parentCompanyId: number, transaction?: Transaction): Promise<number> => {
    return Company.count({ where: { parent_company_id: parentCompanyId }, transaction });
};

export const lockById = async (companyId: number, transaction: Transaction) => {
    return Company.findByPk(companyId, { transaction, lock: transaction.LOCK.UPDATE });
};

// Solo entidades autorizadas. El padre de una sucursal permite identificar la
// suscripción de origen, sin ampliar el acceso del usuario a esa empresa.
export const findRegistrationSources = async (companyIds: number[], transaction: Transaction) => {
    if (companyIds.length === 0) return [];
    const attributes = ['company_id', 'public_id', 'tenant_id', 'parent_company_id', 'is_enabled'];
    return Company.findAll({
        where: { company_id: { [Op.in]: companyIds } },
        attributes,
        include: [{ association: 'parentCompany', attributes }],
        transaction,
    });
};

// Empresa principal por id — solo su id, para quien no necesita el detalle completo.
export const findRootById = async (companyId: number) => {
    return Company.findOne({ where: { company_id: companyId, parent_company_id: null }, attributes: ['company_id'] });
};

// Consultas livianas para recursos independientes del detalle de empresa.
export const findRootIdentityByPublicId = async (publicId: string) => Company.findOne({
    where: { public_id: publicId, parent_company_id: null },
    attributes: ['company_id', 'public_id', 'name', 'tenant_id', 'owner_user_id'],
});

// Empresas raíz dadas y sus sucursales, con nombre.
export const findWithBranchesByRootIds = async (rootIds: number[]) => Company.findAll({
    where: { [Op.or]: [{ company_id: { [Op.in]: rootIds } }, { parent_company_id: { [Op.in]: rootIds } }] },
    attributes: ['company_id', 'name', 'parent_company_id'],
    order: [['name', 'ASC'], ['company_id', 'ASC']],
});

// Borrado físico de empresas y sucursales.
export const hardDeleteByIds = async (ids: number[], transaction: Transaction) => {
    if (ids.length === 0) return;
    await Company.destroy({ where: { company_id: { [Op.in]: ids } }, force: true, transaction });
};

// Borrado lógico de empresas y sucursales.
export const softDeleteByIds = async (ids: number[], transaction: Transaction) => {
    await Company.destroy({ where: { company_id: { [Op.in]: ids } }, transaction });
};

export const findBranchesByParentId = async (companyId: number, allowedIds?: number[]) => Company.findAll({
    where: { parent_company_id: companyId, ...(allowedIds ? { company_id: { [Op.in]: allowedIds } } : {}) },
    attributes: ['company_id', 'public_id', 'name', 'address', 'country_id', 'status'],
    include: [{ association: 'ubigeo', include: [{ association: 'parent', include: [{ association: 'parent' }] }] }],
    order: [['name', 'ASC'], ['public_id', 'ASC']],
});

export const findBranchIdentitiesByParentId = async (companyId: number, allowedIds?: number[]) => Company.findAll({
    where: { parent_company_id: companyId, ...(allowedIds ? { company_id: { [Op.in]: allowedIds } } : {}) },
    attributes: ['company_id', 'public_id', 'name'],
    order: [['name', 'ASC'], ['public_id', 'ASC']],
});

// Crea la empresa (o sucursal) — usado por el alta de empresa (dentro de una transacción, ver
// company.service.ts::register) y por el alta de sucursal (sin transacción, un solo insert).
export const create = async (data: CreationAttributes<Company>, transaction?: Transaction) => {
    return Company.create(data, { transaction });
};

// Actualiza parcialmente la instancia ya cargada — usado por el webhook de MercadoPago para
// activar la empresa una vez confirmado el pago.
export const update = async (company: Company, data: Partial<InferAttributes<Company>>, transaction?: Transaction) => {
    return company.update(data, { transaction });
};

// Empresa por PK con el mismo include de dueño que el listado — usado para armar el DTO de
// respuesta justo después de crearla (findAllPrincipal pagina, esto no).
export const findByIdWithOwner = async (companyId: number) => {
    return Company.findByPk(companyId, {
        include: [
            { association: 'country' },
            { association: 'owner', include: [{ association: 'country' }] },
        ],
    });
};

/**
 * Dueño del tenant — único por grupo, declarado en la empresa primaria
 * (`dsg_bss_company.owner_user_id`). Con su país y rol, para el listado de usuarios
 * de la empresa y las notificaciones de alta.
 */
export const findOwnerByTenantId = async (tenantId: string, transaction?: Transaction) => {
    return Company.findOne({
        where: { tenant_id: tenantId, owner_user_id: { [Op.ne]: null } },
        include: [{ association: 'owner', include: [{ association: 'roleRef' }, { association: 'country' }] }],
        transaction,
    });
};

// user_id del dueño del tenant — null si el grupo todavía no tiene dueño.
export const findOwnerUserIdByTenantId = async (tenantId: string, transaction?: Transaction): Promise<number | null> => {
    const company = await Company.findOne({
        where: { tenant_id: tenantId, owner_user_id: { [Op.ne]: null } },
        attributes: ['owner_user_id'],
        transaction,
    });
    return company?.owner_user_id != null ? Number(company.owner_user_id) : null;
};

/**
 * Empresa principal por `public_id` (UUID único por fila, lo único expuesto en URLs —
 * nunca `company_id` ni `tenant_id`). Trae país y ubigeo, sin usuarios ni sucursales.
 */
export const findByPublicId = async (publicId: string) => {
    return Company.findOne({
        where: { public_id: publicId, parent_company_id: null },
        include: [
            { association: 'country' },
            {
                association: 'ubigeo',
                include: [{ association: 'parent', include: [{ association: 'parent' }] }],
            },
        ],
    });
};

/**
 * Sucursal por `public_id` (UUID propio, distinto del de su empresa padre). Trae país,
 * el ubigeo con su cadena de padres completa y la empresa padre (`parentCompany`)
 * para armar el breadcrumb sin otra consulta.
 */
export const findSucursalByPublicId = async (publicId: string) => {
    return Company.findOne({
        where: { public_id: publicId, parent_company_id: { [Op.ne]: null } },
        include: [
            { association: 'country' },
            {
                association: 'ubigeo',
                include: [{ association: 'parent', include: [{ association: 'parent' }] }],
            },
            { association: 'parentCompany', attributes: ['company_id', 'public_id', 'name'] },
        ],
    });
};

// Sucursales por public_id, con el public_id de su empresa padre.
// Empresas raíz de un tenant (ids, ascendentes) — para bloquear y resolver el plan del grupo.
export const findRootIdsByTenantId = async (tenantId: string, transaction?: Transaction): Promise<number[]> => {
    const roots = await Company.findAll({
        where: { tenant_id: tenantId, parent_company_id: null },
        attributes: ['company_id'],
        order: [['company_id', 'ASC']],
        transaction,
    });
    return roots.map((root) => Number(root.company_id));
};

// Empresa o sucursal por id — public_id, nombre y si es sucursal (sin tenant).
export const findPublicByIds = async (ids: number[]) => {
    if (ids.length === 0) return [];

    return Company.findAll({
        where: { company_id: { [Op.in]: ids } },
        attributes: ['company_id', 'public_id', 'name', 'parent_company_id'],
        order: [['name', 'ASC']],
    });
};

// Empresas o sucursales por id — SOLO uso interno (nunca exponer).
export const findByIds = async (ids: number[]) => {
    if (ids.length === 0) return [];

    return Company.findAll({
        where: { company_id: { [Op.in]: ids } },
        attributes: ['company_id', 'tenant_id', 'name'],
    });
};

/**
 * Sucursal pedida por `public_id`, con su empresa padre — solo los campos que
 * necesita el árbol liviano de reservas. `parent_company_id != null` descarta
 * que un public_id de empresa principal se use como si fuera sucursal.
 */
export const findBranchTreeNodeByPublicId = async (publicId: string) => {
    return Company.findOne({
        where: { public_id: publicId, parent_company_id: { [Op.ne]: null } },
        attributes: ['company_id', 'public_id', 'name', 'status', 'parent_company_id'],
        include: [{ association: 'parentCompany', attributes: ['company_id', 'public_id', 'name'] }],
    });
};

// Empresas o sucursales por public_id — id, tenant y padre, para validar asignaciones.
export const findIdentitiesByPublicIds = async (publicIds: string[]) => {
    if (publicIds.length === 0) return [];

    return Company.findAll({
        where: { public_id: { [Op.in]: publicIds } },
        attributes: ['company_id', 'tenant_id', 'parent_company_id'],
    });
};

// Empresas o sucursales por id con su dirección y ubigeo completo.
export const findLocationsByIds = async (ids: number[]) => {
    if (ids.length === 0) return [];

    return Company.findAll({
        where: { company_id: { [Op.in]: ids } },
        attributes: ['company_id', 'public_id', 'name', 'address', 'country_id', 'parent_company_id'],
        include: [{ association: 'ubigeo', include: [{ association: 'parent', include: [{ association: 'parent' }] }] }],
        order: [['name', 'ASC']],
    });
};
