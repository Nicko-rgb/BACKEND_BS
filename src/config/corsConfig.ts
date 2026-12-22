// Orígenes permitidos de CORS_ORIGIN (separados por comas).
const allowedOrigins = (): string[] =>
    (process.env.CORS_ORIGIN ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);

// Sin Origin (webhooks, Postman, navegación) se permite; con Origin, solo si está en CORS_ORIGIN.
export const isAllowedOrigin = (origin?: string): boolean => !origin || allowedOrigins().includes(origin);
