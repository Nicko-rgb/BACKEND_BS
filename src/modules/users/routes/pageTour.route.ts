import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validateQuery } from '../../../shared/middlewares/validateDTO';
import { completePageTourSchema, pageTourQuerySchema } from '../dto/pageTour.schema';
import { completePageTour, getPageTour } from '../controllers/pageTour.controller';

const router = createRouter();

/**
 * @route GET /api/v2/users/me/page-tour?pageKey=page_name_key
 * @desc  Si el usuario ya completó el tour de la página
 * @access Sesión válida
 */
router.get('/me/page-tour', resolveAuthorization(), validateQuery(pageTourQuerySchema), getPageTour);

/**
 * @route PUT /api/v2/users/me/page-tour
 * @desc  Marca como completado el tour de la página ({ pageKey })
 * @access Sesión válida
 */
router.put('/me/page-tour', resolveAuthorization(), validateDTO(completePageTourSchema), completePageTour);

export default router;
