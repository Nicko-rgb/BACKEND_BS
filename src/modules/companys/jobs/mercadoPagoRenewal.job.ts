import cron from 'node-cron';
import logger from '../../../config/logger';
import { renewExpiringAccounts } from '../service/mercadoPagoConnection.service';
import { toErrorMessage } from '../../../shared/errors/errorUtils';

const CRON_EXPRESSION = '0 4 * * *';
const CRON_TIMEZONE = 'America/Lima';

/** Corre al arrancar y cada día a las 4:00 (hora Lima); devuelve la tarea para el graceful shutdown. */
export const startMercadoPagoRenewal = () => {
    let running = false;

    const run = async () => {
        if (running) return;
        running = true;
        try {
            await renewExpiringAccounts();
        } catch (error: unknown) {
            logger.error('[MercadoPagoRenewal] No se pudieron renovar las cuentas', { error: toErrorMessage(error) });
        } finally {
            running = false;
        }
    };

    void run();
    return cron.schedule(CRON_EXPRESSION, () => { void run(); }, { timezone: CRON_TIMEZONE });
};
