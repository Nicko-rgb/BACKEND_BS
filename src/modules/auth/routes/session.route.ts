import { createRouter } from '../../../shared/utils/createRouter';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import { verificarTokenAuth } from '../../../shared/middlewares/verificarTokenAuth';
import { loginSchema, registerBookingSchema, socialLoginSchema } from '../dto/session.schema';
import { loginAdmin, loginBooking, registerBooking, loginGoogle, loginFacebook, logout } from '../controllers/session.controller';

const router = createRouter();

/**
 * @route POST /api/v2/auth/admin/login
 * @desc  Login del panel admin — bloquea usuarios con role 'cliente' o deshabilitados
 * @access Público
 */
router.post('/admin/login', validateDTO(loginSchema), loginAdmin);

/**
 * @route POST /api/v2/auth/booking/login
 * @desc  Login del portal de reservas — solo usuarios con role 'cliente'
 * @access Público
 */
router.post('/booking/login', validateDTO(loginSchema), loginBooking);

/**
 * @route POST /api/v2/auth/booking/register
 * @desc  Registro de cliente en el portal de reservas — crea la cuenta con rol 'cliente' y devuelve la sesión iniciada
 * @access Público
 */
router.post('/booking/register', validateDTO(registerBookingSchema), registerBooking);

/**
 * @route POST /api/v2/auth/booking/google
 * @desc  Login o registro rápido con Google — verifica el ID token, vincula por correo o crea el cliente
 * @access Público
 */
router.post('/booking/google', validateDTO(socialLoginSchema), loginGoogle);

/**
 * @route POST /api/v2/auth/booking/facebook
 * @desc  Login o registro rápido con Facebook — verifica el access token, vincula por correo o crea el cliente (sin correo, solo por su id)
 * @access Público
 */
router.post('/booking/facebook', validateDTO(socialLoginSchema), loginFacebook);

/**
 * @route POST /api/v2/auth/logout
 * @desc  Cierra la sesión actual (revoca su jti) — sirve para las dos apps
 * @access Autenticado
 */
router.post('/logout', verificarTokenAuth, logout);

export default router;
