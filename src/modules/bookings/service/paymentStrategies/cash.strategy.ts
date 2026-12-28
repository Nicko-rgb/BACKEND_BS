import type { PaymentStrategy } from '../../interfaces/checkout.interface';

// Efectivo: sin movimiento; las reservas quedan pendientes y el job las libera si el cliente no llega.
export const cashStrategy: PaymentStrategy = {
    message: 'Reserva registrada. Paga en la sucursal antes de la hora de inicio',
    validate: async () => { },
    movement: () => null,
};
