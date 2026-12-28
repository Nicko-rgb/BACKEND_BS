import { createRouter } from '../../../shared/utils/createRouter';
import bookingAdminRoutes from './bookingAdmin.route';
import checkoutRoutes from './checkout.route';
import holdBookingRoutes from './holdBooking.route';
import recursosBookingRoutes from './recursosBooking.route';

const router = createRouter();
router.use('/bookings/admin', bookingAdminRoutes);
router.use('/bookings/holds', holdBookingRoutes);
router.use('/bookings/checkout', checkoutRoutes);
router.use('/bookings', recursosBookingRoutes);

export default router;
