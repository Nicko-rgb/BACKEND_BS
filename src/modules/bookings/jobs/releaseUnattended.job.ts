import cron from 'node-cron';
import logger from '../../../config/logger';
import { releaseUnattended } from '../service/bookingAdmin.service';
import { toErrorMessage } from '../../../shared/errors/errorUtils';

const CRON_EXPRESSION = '* * * * *';
// Minutos de tolerancia después de la hora de inicio.
const GRACE_MINUTES = 10;

/** Corre al arrancar y cada minuto; devuelve la tarea para el graceful shutdown. */
export const startReleaseUnattended = () => {
    let running = false;

    const run = async () => {
        if (running) return;
        running = true;
        try {
            const released = await releaseUnattended(GRACE_MINUTES);
            if (released > 0) logger.info(`[ReleaseUnattended] ${released} reserva(s) liberadas`);
        } catch (error: unknown) {
            logger.error('[ReleaseUnattended] No se pudieron liberar las reservas', { error: toErrorMessage(error) });
        } finally {
            running = false;
        }
    };

    void run();
    return cron.schedule(CRON_EXPRESSION, () => { void run(); });
};
