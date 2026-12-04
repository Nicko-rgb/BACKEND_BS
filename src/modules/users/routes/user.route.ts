import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { getOwnProfile } from '../controllers/user.controller';

const router = createRouter();

/**
 * @route GET /api/v2/users/me
 * @desc  Detalle del propio perfil
 * @access user.profile_view
 */
router.get('/me', resolveAuthorization('user.profile_view'), getOwnProfile);

export default router;
