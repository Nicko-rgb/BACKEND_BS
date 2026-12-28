import type { BookingHold } from '../database/models';

export interface HoldSlotInput {
    date: string;
    startTime: string;
    endTime: string;
}

export interface CreateHoldsInput {
    spacePublicId: string;
    holds: HoldSlotInput[];
}

export interface ReleaseHoldsInput {
    spacePublicId: string;
    holds?: HoldSlotInput[];
}

// Cambio de rango de un hold propio: de la franja `from` a `to`.
export interface ResizeHoldInput {
    spacePublicId: string;
    from: HoldSlotInput;
    to: HoldSlotInput;
}

export interface ExtendHoldsInput {
    spacePublicId: string;
}

// Ventana compartida por todos los holds activos del usuario en el espacio.
export interface HoldWindow {
    expiresAt: Date;
    extensionCount: number;
    extensionLimit: number;
}

export interface CreateHoldsResult {
    held: BookingHold[];
    /** Holds previos que se unieron a una franja nueva. */
    replaced: HoldSlotInput[];
    rejected: (HoldSlotInput & { reason: string })[];
    window: HoldWindow | null;
}
