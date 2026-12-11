import { createRouter } from '../../../shared/utils/createRouter';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import { passwordRequestSchema, passwordResetSchema, passwordResetValidateSchema } from '../dto/passwordReset.schema';
import { passwordRequest, passwordReset, passwordResetValidateToken } from '../controllers/passwordReset.controller';

const router = createRouter();

/**
 * @route POST /api/v2/auth/password-request
 * @desc  Envía el enlace de recuperación de contraseña (clientes y administrativos) — respuesta genérica, exista o no el correo
 * @access Público
 */
router.post('/password-request', validateDTO(passwordRequestSchema), passwordRequest);

/**
 * @route POST /api/v2/auth/reset-validate-token
 * @desc  Comprueba que el enlace de recuperación siga vigente, sin consumirlo
 * @access Público
 */
router.post('/reset-validate-token', validateDTO(passwordResetValidateSchema), passwordResetValidateToken);

/**
 * @route POST /api/v2/auth/password-reset
 * @desc  Consume el enlace de recuperación (un solo uso) y guarda la nueva contraseña
 * @access Público
 */
router.post('/password-reset', validateDTO(passwordResetSchema), passwordReset);

export default router;
