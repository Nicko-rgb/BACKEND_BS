import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId, validateQuery } from '../../../shared/middlewares/validateDTO';
import {
    assignableEntitiesQuerySchema, createUserSchema, listUsersQuerySchema, updateUserSchema, updateUserStatusSchema,
} from '../dto/usersManage.schema';
import {
    createUser, deleteUser, getUserDetail, listAssignableEntities, listCreatableRoles, listUsers, updateUser, updateUserStatus,
} from '../controllers/usersManage.controller';

const router = createRouter();

/**
 * @route GET /api/v2/users
 * @desc  Lista paginada de los usuarios del alcance (system todos, super_admin su tenant, el resto sus entidades)
 * @access user.view
 */
router.get('/', resolveAuthorization('user.view'), validateQuery(listUsersQuerySchema), listUsers);

/**
 * @route GET /api/v2/users/roles
 * @desc  Roles que el usuario autenticado puede crear
 * @access user.create
 */
router.get('/roles', resolveAuthorization('user.create'), listCreatableRoles);

/**
 * @route GET /api/v2/users/assignable-entities
 * @desc  Empresas y sucursales que el usuario autenticado puede asignar — system indica `tenantId`
 * @access user.create o user.edit
 */
router.get('/assignable-entities', resolveAuthorization('user.create', 'user.edit'), validateQuery(assignableEntitiesQuerySchema), listAssignableEntities);

/**
 * @route POST /api/v2/users
 * @desc  Crea un usuario con su rol, plantilla de permisos y asignaciones
 * @access user.create
 */
router.post('/', resolveAuthorization('user.create'), validateDTO(createUserSchema), createUser);

/**
 * @route GET /api/v2/users/:userPublicId
 * @desc  Detalle de un usuario con quién lo creó y sus empresas y sucursales asignadas
 * @access user.view
 */
router.get('/:userPublicId', resolveAuthorization('user.view'), validatePublicId('userPublicId'), getUserDetail);

/**
 * @route PUT /api/v2/users/:userPublicId
 * @desc  Edita los datos personales y las asignaciones dentro del alcance (sin contraseña, rol ni tenant)
 * @access user.edit
 */
router.put('/:userPublicId', resolveAuthorization('user.edit'), validatePublicId('userPublicId'), validateDTO(updateUserSchema), updateUser);

/**
 * @route PATCH /api/v2/users/:userPublicId/status
 * @desc  Habilita o inhabilita un usuario
 * @access user.edit
 */
router.patch('/:userPublicId/status', resolveAuthorization('user.edit'), validatePublicId('userPublicId'), validateDTO(updateUserStatusSchema), updateUserStatus);

/**
 * @route DELETE /api/v2/users/:userPublicId
 * @desc  Borrado lógico de un usuario (no dueño ni cliente) — quita sus asignaciones y permisos
 * @access user.delete
 */
router.delete('/:userPublicId', resolveAuthorization('user.delete'), validatePublicId('userPublicId'), deleteUser);

export default router;
