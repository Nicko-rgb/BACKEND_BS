import { createRouter } from '../../../shared/utils/createRouter';
import { resolveClientAuth } from '../../../shared/middlewares/resolveClientAuth';
import { validateDTO } from '../../../shared/middlewares/validateDTO';
import { createHoldsSchema, extendHoldsSchema, releaseHoldsSchema, resizeHoldSchema } from '../dto/holdBooking.schema';
import { createHolds, extendHolds, releaseHolds, resizeHold } from '../controllers/holdBooking.controller';

const router = createRouter();

/**
 * @route POST /api/v2/bookings/holds
 * @desc  Bloquea franjas del espacio por 5 min (ventana compartida por los holds del usuario); crea las que no chocan
 *        y devuelve las rechazadas con su motivo. Una franja pegada a otra propia se une en un solo hold, validando
 *        la duración mínima y máxima del bloque unido. Emite 'hold:released' de las unidas y 'hold:created'
 * @access sesión del portal de reservas
 */
router.post('/',
    resolveClientAuth(),
    validateDTO(createHoldsSchema),
    createHolds
);

/**
 * @route POST /api/v2/bookings/holds/release
 * @desc  Libera franjas propias del espacio, o todas si no se envía `holds`. Emite 'hold:released'
 * @access sesión del portal de reservas
 */
router.post('/release',
    resolveClientAuth(),
    validateDTO(releaseHoldsSchema),
    releaseHolds
);

/**
 * @route POST /api/v2/bookings/holds/resize
 * @desc  Cambia el rango de un hold propio (`from` → `to`) sin tocar su vencimiento; si queda pegado a otro propio
 *        se unen. Emite 'hold:released' de las franjas anteriores y 'hold:created' de la nueva
 * @access sesión del portal de reservas
 */
router.post('/resize',
    resolveClientAuth(),
    validateDTO(resizeHoldSchema),
    resizeHold
);

/**
 * @route POST /api/v2/bookings/holds/extend
 * @desc  Suma +2 min a la ventana de los holds propios del espacio, una sola vez. Emite 'hold:extended'
 * @access sesión del portal de reservas
 */
router.post('/extend',
    resolveClientAuth(),
    validateDTO(extendHoldsSchema),
    extendHolds
);

export default router;
