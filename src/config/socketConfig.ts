/**
 * Configuración de Socket.IO — tiempo real para disponibilidad de espacios.
 */
import { Server, Socket } from 'socket.io';
import type { Server as HttpServer } from 'http';
import chalk from 'chalk';
import logger from './logger';
import { isAllowedOrigin } from './corsConfig';
import { toErrorMessage } from '../shared/errors/errorUtils';
import { publicIdSchema } from '../shared/dto/publicId.schema';

let io: Server | undefined;

interface SpaceRoomPayload {
    spacePublicId?: string;
    startDate?: string;
    endDate?: string;
}

const MAX_ROOM_DAYS = 62;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const spaceRoom = (spacePublicId: string, date: string) => `space:${spacePublicId}:${date}`;

/** Salas de cada fecha del rango (inclusivo); vacío si el payload es inválido o supera MAX_ROOM_DAYS. */
const spaceRooms = ({ spacePublicId, startDate, endDate }: SpaceRoomPayload = {}): string[] => {
    if (publicIdSchema.validate(spacePublicId).error || !DATE_PATTERN.test(startDate ?? '') || !DATE_PATTERN.test(endDate ?? '')) return [];
    const start = Date.parse(`${startDate}T00:00:00Z`);
    const days = (Date.parse(`${endDate}T00:00:00Z`) - start) / 86400000;
    if (!Number.isInteger(days) || days < 0 || days >= MAX_ROOM_DAYS) return [];
    return Array.from({ length: days + 1 }, (_, index) => spaceRoom(spacePublicId!, new Date(start + index * 86400000).toISOString().slice(0, 10)));
};

/**
 * Envuelve un handler de evento de socket en try/catch. A diferencia de
 * Express, Socket.IO no tiene un next(err) que reenvíe a un error-handler
 * global — si un handler lanza acá sin capturarlo, Node lo trata como
 * excepción no capturada y tumba TODO el proceso, no solo esa conexión.
 */
function safeSocketHandler<T extends unknown[]>(socket: Socket, eventName: string, handler: (...args: T) => void) {
    return (...args: T) => {
        try {
            handler(...args);
        } catch (error: unknown) {
            logger.error(`[Socket] Error en handler '${eventName}'`, { socketId: socket.id, error: toErrorMessage(error) });
        }
    };
}

/**
 * Inicializa Socket.IO con el servidor HTTP.
 * Si Redis está habilitado, conecta el Redis adapter para soportar
 * múltiples instancias del servidor (escalado horizontal).
 */
export const initSocket = async (server: HttpServer): Promise<Server> => {
    io = new Server(server, {
        cors: {
            origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
            methods: ['GET', 'POST'],
            credentials: true
        },
        // Rechaza la conexión (WebSocket o polling) si el Origin no está en CORS_ORIGIN.
        allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin))
    });

    // Redis adapter — necesario para que los eventos de socket se propaguen
    // entre múltiples instancias del servidor detrás de un load balancer.
    // Si Redis no está disponible, Socket.IO funciona en modo single-server.
    if (process.env.REDIS_ENABLED === 'true' && process.env.REDIS_URL) {
        try {
            const { createAdapter } = await import('@socket.io/redis-adapter');
            const { createClient } = await import('redis');

            // Pub/sub requiere conexiones dedicadas — no reutilizar el cliente principal
            const pubClient = createClient({ url: process.env.REDIS_URL });
            const subClient = pubClient.duplicate();

            await Promise.all([pubClient.connect(), subClient.connect()]);
            io.adapter(createAdapter(pubClient, subClient));

            console.log(chalk.green('   - ✅ Socket.IO: Redis adapter conectado (modo multi-servidor)'));
        } catch (error: unknown) {
            // No bloquear el arranque si Redis falla — degradar a single-server
            logger.warn(`Redis adapter no disponible. Socket.IO en modo single-server. (${toErrorMessage(error)})`);
        }
    }

    io.on('connection', (socket: Socket) => {
        logger.debug(`Usuario conectado: ${socket.id}`);

        // { spacePublicId, startDate, endDate } → una sala por fecha: "space:<publicId>:<YYYY-MM-DD>"
        socket.on('join_space', safeSocketHandler(socket, 'join_space', (payload: SpaceRoomPayload) => {
            const rooms = spaceRooms(payload);
            if (rooms.length === 0) return;
            socket.join(rooms);
            socket.emit('join_space_success', { rooms });
        }));

        socket.on('leave_space', safeSocketHandler(socket, 'leave_space', (payload: SpaceRoomPayload) => {
            spaceRooms(payload).forEach((room) => socket.leave(room));
        }));

        socket.on('disconnect', safeSocketHandler(socket, 'disconnect', () => {
            logger.debug(`Usuario desconectado: ${socket.id}`);
        }));
    });

    return io;
};

/**
 * Obtiene la instancia de io ya inicializada
 */
export const getIO = (): Server => {
    if (!io) {
        throw new Error('Socket.IO no ha sido inicializado!');
    }
    return io;
};
