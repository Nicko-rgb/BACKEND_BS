import upload from '../../../shared/middlewares/uploadMiddleware';
import { createRouter } from '../../../shared/utils/createRouter';
import { resolveAuthorization } from '../../../shared/middlewares/resolveAuthorization';
import { validateDTO, validatePublicId } from '../../../shared/middlewares/validateDTO';
import { connectMercadoPagoSchema, manualPaymentAccountSchema } from '../dto/paymentConfig.schema';
import {
    listManualAccounts, getManualAccount, saveManualAccount, deleteManualAccount,
    getMercadoPagoAuthorizationUrl, connectMercadoPago, getMercadoPagoStatus, disconnectMercadoPago,
} from '../controllers/paymentConfig.controller';

const router = createRouter();

/**
 * @route POST /api/v2/payment-config/mercadopago-oauth/connection
 * @desc  Conecta la cuenta autorizada en Mercado Pago (`code` + `state`) a su sucursal.
 * @access system, super_admin (dueño de la empresa)
 */
router.post('/mercadopago-oauth/connection',
    resolveAuthorization('payment.account_manage'),
    validateDTO(connectMercadoPagoSchema),
    connectMercadoPago
);

/**
 * @route POST /api/v2/payment-config/:sucursalPublicId/mercadopago-oauth/authorization
 * @desc  Devuelve la URL de Mercado Pago donde se autoriza la conexión (`{ authorizationUrl }`).
 * @access system, super_admin (dueño de la empresa)
 */
router.post('/:sucursalPublicId/mercadopago-oauth/authorization',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    getMercadoPagoAuthorizationUrl
);

/**
 * @route GET /api/v2/payment-config/:sucursalPublicId/mercadopago-credential
 * @desc  Estado de la conexión (`{ connected, needsReconnect, environment, account }`).
 * @access system, super_admin (dueño de la empresa)
 */
router.get('/:sucursalPublicId/mercadopago-credential',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    getMercadoPagoStatus
);

/**
 * @route DELETE /api/v2/payment-config/:sucursalPublicId/mercadopago-credential
 * @desc  Desconecta la cuenta: elimina la credencial de Mercado Pago de la sucursal.
 * @access system, super_admin (dueño de la empresa)
 */
router.delete('/:sucursalPublicId/mercadopago-credential',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    disconnectMercadoPago
);

// ---------------------------------------------------------------

// Una cuenta manual por sucursal y tipo de pago.
router.get('/:sucursalPublicId/manual-accounts',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    listManualAccounts
);

router.get('/:sucursalPublicId/manual-accounts/:paymentTypeId',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    getManualAccount
);
router.put('/:sucursalPublicId/manual-accounts/:paymentTypeId',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    upload.single('account_qr'),
    validateDTO(manualPaymentAccountSchema),
    saveManualAccount
);
router.delete('/:sucursalPublicId/manual-accounts/:paymentTypeId',
    resolveAuthorization('payment.account_manage'),
    validatePublicId('sucursalPublicId'),
    deleteManualAccount
);



export default router;
