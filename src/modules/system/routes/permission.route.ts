import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateQuery, validateDTO } from '../../../shared/middlewares/validateDTO';
import { listPermissionsQuerySchema, createPermissionSchema, updatePermissionSchema } from '../dto/permission.dto';
import { listAdmin, listModules, create, update, remove } from '../controllers/permission.controller';

const router = createRouter();

/**
 * @route GET /api/v2/system/permissions
 * @desc  Catálogo de permisos — con page/limit pagina (tabla); sin ellos trae todo (pickers).
 *        Con `search`, busca por key o label; con `module`/`group`, filtra por módulo/grupo (combinables)
 * @access system
 */
router.get('/permissions', resolveAuthorization('system.full_access'), validateQuery(listPermissionsQuerySchema), listAdmin);

/**
 * @route GET /api/v2/system/permissions/modules
 * @desc  Módulos y grupos distintos del catálogo ({ modules, groups }) — un solo request para
 *        poblar los dos filtros del frontend
 * @access system
 */
router.get('/permissions/modules', resolveAuthorization('system.full_access'), listModules);

/**
 * @route POST /api/v2/system/permissions
 * @desc  Crea un permiso nuevo
 * @access system
 */
router.post('/permissions', resolveAuthorization('system.full_access'), validateDTO(createPermissionSchema), create);

/**
 * @route PUT /api/v2/system/permissions/:id
 * @desc  Actualiza un permiso existente
 * @access system
 */
router.put('/permissions/:id', resolveAuthorization('system.full_access'), validateDTO(updatePermissionSchema), update);

/**
 * @route DELETE /api/v2/system/permissions/:id
 * @desc  Elimina un permiso — bloqueado si todavía está en uso
 * @access system
 */
router.delete('/permissions/:id', resolveAuthorization('system.full_access'), remove);

export default router;
