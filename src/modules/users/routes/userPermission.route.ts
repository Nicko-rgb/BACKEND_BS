import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validatePublicId } from '../../../shared/middlewares/validateDTO';
import { getUserPermissions } from '../controllers/userPermission.controller';

const router = createRouter();

/**
 * @route GET /api/v2/users/:userPublicId/permissions
 * @desc  Claves de los permisos actuales de un usuario
 * @access system.full_access
 */
router.get('/:userPublicId/permissions', resolveAuthorization('system.full_access'), validatePublicId('userPublicId'), getUserPermissions);

export default router;
