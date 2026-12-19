import { toHoldSlot } from '../utils/bookingSocket';
import type { BookingHold } from '../database/models';
import type { CreateHoldsResult, HoldWindow } from '../interfaces/holdBooking.interface';

export const toHoldWindowDto = (window: HoldWindow | null) => ({
    expiresAt: window?.expiresAt ?? null,
    extensionCount: window?.extensionCount ?? 0,
    extensionLimit: window?.extensionLimit ?? 0,
});

// Holds creados, franjas rechazadas con su motivo y la ventana compartida para el cronómetro.
export const toCreateHoldsDto = ({ held, rejected, window }: CreateHoldsResult) => ({
    held: held.map(toHoldSlot),
    rejected,
    ...toHoldWindowDto(window),
});

export const toReleasedHoldsDto = (released: BookingHold[]) => ({ released: released.map(toHoldSlot) });
