import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validatePublicId } from '../../../shared/middlewares/validateDTO';
import { getOwnProfile, listByCompany } from '../controllers/user.controller';

const router = createRouter();

/**
 * @route GET /api/v2/users/company/:companyPublicId/users-for-company
 * @desc  Usuarios de la empresa y sus sucursales, con sus asignaciones
 * @access con company.view
 */
router.get('/company/:companyPublicId/users-for-company', resolveAuthorization('company.view'), validatePublicId('companyPublicId'), listByCompany);

/**
 * @route GET /api/v2/users/me
 * @desc  Detalle del propio perfil
 * @access con user.profile_view
 */
router.get('/me', resolveAuthorization('user.profile_view'), getOwnProfile);

export default router;
