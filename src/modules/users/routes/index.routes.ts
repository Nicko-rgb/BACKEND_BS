import { createRouter } from '../../../shared/utils/createRouter';
import userRoutes from './user.route';
import usersManageRoutes from './usersManage.route';
import userPermissionRoutes from './userPermission.route';

const router = createRouter();

router.use('/users', userRoutes);
router.use('/users', usersManageRoutes);
router.use('/users', userPermissionRoutes);

export default router;
