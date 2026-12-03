import { createRouter } from '../../../shared/utils/createRouter';
import userRoutes from './user.route';

const router = createRouter();

router.use('/users', userRoutes);

export default router;
