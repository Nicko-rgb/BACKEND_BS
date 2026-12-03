import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import { createRoleSchema, updateRoleSchema, replaceRolePermissionsSchema } from '../dto/role.dto';
import { listAll, create, update, remove, getPermissions, replacePermissions } from '../controllers/role.controller';

const router = createRouter();

/**
 * @route GET /api/v2/system/roles
 * @desc  Roles visibles para el usuario autenticado, sin paginar — system ve el catálogo completo;
 *        el resto, solo los roles que puede asignar (ver roleHierarchy.ts)
 * @access cualquier usuario autenticado
 */
router.get('/roles', resolveAuthorization(), listAll);

/**
 * @route POST /api/v2/system/roles
 * @desc  Crea un rol nuevo
 * @access system
 */
router.post('/roles', resolveAuthorization('system.full_access'), validateDTO(createRoleSchema), create);

/**
 * @route PUT /api/v2/system/roles/:id
 * @desc  Edición parcial de un rol (label/scope_level/is_active) — key no se edita
 * @access system
 */
router.put('/roles/:id', resolveAuthorization('system.full_access'), validateDTO(updateRoleSchema), update);

/**
 * @route DELETE /api/v2/system/roles/:id
 * @desc  Elimina un rol — bloqueado si es uno de los roles base o si todavía tiene usuarios asignados
 * @access system
 */
router.delete('/roles/:id', resolveAuthorization('system.full_access'), remove);

/**
 * @route GET /api/v2/system/roles/:id/permissions
 * @desc  Keys de la plantilla, GET DE PLANTILLA DE PERMISO PARA UN ROL - RolePermission.ts
 * @access system
 */
router.get('/roles/:id/permissions', resolveAuthorization('system.full_access'), getPermissions);

/**
 * @route PUT /api/v2/system/roles/:id/permissions
 * @desc  Reemplaza el set de PERMISOS para un ROL - RolePermission.ts
 * @access system
 */
router.put('/roles/:id/permissions', resolveAuthorization('system.full_access'), validateDTO(replaceRolePermissionsSchema), replacePermissions);

export default router;
