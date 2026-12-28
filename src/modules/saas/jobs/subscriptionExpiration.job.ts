import cron from 'node-cron';
import logger from '../../../config/logger';
import { expirePaymentLinks, expireSubscriptions } from '../service/subscription.service';
import { toErrorMessage } from '../../../shared/errors/errorUtils';

const cronExpression = '0 0 * * *';
const CRON_TIMEZONE = 'America/Lima';
// Gracia tras el fin del período para que MercadoPago cobre o reintente la renovación antes de quitar la vigencia (3 días).
const CHARGE_WINDOW_HOURS = 72;

if (!cron.validate(cronExpression)) {
    throw new Error(`[SubscriptionExpiration] Expresión cron inválida: "${cronExpression}" (SUBSCRIPTION_EXPIRATION_CRON)`);
}

/** Corre al arrancar y cada medianoche (hora Lima); devuelve la tarea para el graceful shutdown. */
export const startSubscriptionExpiration = () => {
    let running = false;

    const run = async () => {
        if (running) return;
        running = true;
        try {
            await expireSubscriptions(CHARGE_WINDOW_HOURS);
            await expirePaymentLinks();
        } catch (error: unknown) {
            logger.error('[SubscriptionExpiration] No se pudo actualizar la vigencia', { error: toErrorMessage(error) });
        } finally {
            running = false;
        }
    };

    void run();
    return cron.schedule(cronExpression, () => { void run(); }, { timezone: CRON_TIMEZONE });
};
