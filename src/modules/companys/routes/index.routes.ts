import { createRouter } from '../../../shared/utils/createRouter';
import companyRoutes from './company.route';
import sucursalRoutes from './sucursal.route';
import sucursalConfigRoutes from './sucursalConfig.route';
import spaceRoutes from './space.route';
import hourRoutes from './hours.route';
import paymentConfigRoutes from './paymentConfig.route';
import sucursalBookingRoutes from './sucursalBooking.route';

const router = createRouter();


router.use('/companys', companyRoutes);
router.use('/sucursals', sucursalRoutes);
router.use('/sucursal', sucursalBookingRoutes);
router.use('/sucursal-configurations', sucursalConfigRoutes);
router.use('/spaces', spaceRoutes);
router.use('/hours', hourRoutes);
router.use('/payment-config', paymentConfigRoutes);

// router.use('/config-company', configCompanyRoutes);


export default router;
