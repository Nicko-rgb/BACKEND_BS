import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId } from '../../../shared/middlewares/validateDTO';
import { replaceUserPermissionsSchema } from '../dto/usersManage.schema';
import { getUserPermissions, listAssignablePermissions, replaceUserPermissions } from '../controllers/userPermission.controller';

const router = createRouter();

/**
 * @route GET /api/v2/users/permissions/assignable
 * @desc  Catálogo del picker de permisos — system todo; el resto solo ASSIGNABLE_PERMISSION_KEYS
 * @access user.permission_manage
 */
router.get('/permissions/assignable',
    resolveAuthorization('user.permission_manage'),
    listAssignablePermissions
);

/**
 * @route GET /api/v2/users/:userPublicId/permissions
 * @desc  Keys de los permisos actuales del usuario
 * @access user.permission_manage
 */
router.get('/:userPublicId/permissions',
    resolveAuthorization('user.permission_manage'),
    validatePublicId('userPublicId'),
    getUserPermissions
);

/**
 * @route PUT /api/v2/users/:userPublicId/permissions
 * @desc  Reemplaza los permisos del usuario — un no-system solo dentro de ASSIGNABLE_PERMISSION_KEYS
 * @access user.permission_manage
 */
router.put('/:userPublicId/permissions',
    resolveAuthorization('user.permission_manage'),
    validatePublicId('userPublicId'),
    validateDTO(replaceUserPermissionsSchema),
    replaceUserPermissions
);

export default router;
