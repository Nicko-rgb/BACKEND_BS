import { createRouter } from "../../../shared/utils/createRouter";
import { resolveAuthorization } from "../../../shared/middlewares/resolveAuthorization";
import { validateDTO, validatePublicId, validateQuery } from "../../../shared/middlewares/validateDTO";
import { createSystemUserSchema, listUsersQuerySchema, updateUserSchema } from "../dto/usersManage.schema";
import { createSystemUser, getUserTree, listAllUsers, updateUser } from "../controllers/usersManage.controller";

const router = createRouter();

/**
 * @route GET /api/v2/users
 * @desc  Lista paginada de todos los usuarios, con búsqueda por nombre y filtro por país
 * @access system.full_access
 */

router.get('/', resolveAuthorization('system.full_access'), validateQuery(listUsersQuerySchema), listAllUsers);

/**
 * @route POST /api/v2/users
 * @desc  Crea un usuario con rol system
 * @access system.full_access - USUARIO DE SISTEMA
 */
router.post('/', resolveAuthorization('system.full_access'), validateDTO(createSystemUserSchema), createSystemUser);

/**
 * @route GET /api/v2/users/:userPublicId/tree
 * @desc  Detalle de un usuario: quién lo creó y sus empresas y sucursales asignadas
 * @access system.full_access
 */
router.get('/:userPublicId/tree', resolveAuthorization('system.full_access'), validatePublicId('userPublicId'), getUserTree);

/**
 * @route PUT /api/v2/users/:userPublicId
 * @desc  Edita los datos personales de un usuario (sin contraseña, rol ni tenant)
 * @access system.full_access
 */
router.put('/:userPublicId', resolveAuthorization('system.full_access'), validatePublicId('userPublicId'), validateDTO(updateUserSchema), updateUser);

export default router;