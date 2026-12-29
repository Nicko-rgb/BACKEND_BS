import cron from 'node-cron';
import logger from '../../../config/logger';
import { reconcileStale } from '../service/bookingGateway.service';
import { toErrorMessage } from '../../../shared/errors/errorUtils';

const CRON_EXPRESSION = '*/5 * * * *';

/** Cada 5 min consulta a Mercado Pago los cobros de reservas que siguen en proceso; devuelve la tarea para el graceful shutdown. */
export const startGatewayReconcile = () => {
    let running = false;

    const run = async () => {
        if (running) return;
        running = true;
        try {
            const checked = await reconcileStale();
            if (checked > 0) logger.info(`[GatewayReconcile] ${checked} cobro(s) en proceso consultados`);
        } catch (error: unknown) {
            logger.error('[GatewayReconcile] No se pudieron consultar los cobros en proceso', { error: toErrorMessage(error) });
        } finally {
            running = false;
        }
    };

    return cron.schedule(CRON_EXPRESSION, () => { void run(); });
};
