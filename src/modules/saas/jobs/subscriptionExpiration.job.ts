import cron from 'node-cron';
import logger from '../../../config/logger';
import { expireSubscriptions } from '../service/subscription.service';
import { toErrorMessage } from '../../../shared/errors/errorUtils';

const cronExpression = '0 0 * * *';
// Días que MercadoPago reintenta un cobro rechazado antes de dar la cuota por perdida.
const RECURRING_RETRY_GRACE_DAYS = 10;

if (!cron.validate(cronExpression)) {
    throw new Error(`[SubscriptionExpiration] Expresión cron inválida: "${cronExpression}" (SUBSCRIPTION_EXPIRATION_CRON)`);
}

/** Corre al arrancar y cada noche media noche; devuelve la tarea para el graceful shutdown. */
export const startSubscriptionExpiration = () => {
    let running = false;

    const run = async () => {
        if (running) return;
        running = true;
        try {
            await expireSubscriptions(RECURRING_RETRY_GRACE_DAYS);
        } catch (error: unknown) {
            logger.error('[SubscriptionExpiration] No se pudo actualizar la vigencia', { error: toErrorMessage(error) });
        } finally {
            running = false;
        }
    };

    void run();
    return cron.schedule(cronExpression, () => { void run(); });
};
