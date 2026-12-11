import { createRouter } from '../../../shared/utils/createRouter';
import sessionRoutes from './session.route';
import passwordResetRoutes from './passwordReset.route';

const router = createRouter();

router.use('/auth', sessionRoutes);
router.use('/auth', passwordResetRoutes);

export default router;
