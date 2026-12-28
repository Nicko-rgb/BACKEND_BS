import { BadRequestError } from '../../../../shared/errors/CustomErrors';
import * as MercadoPagoCredentialRepository from '../../../companys/repository/mercadoPagoCredential.repository';
import type { PaymentStrategy } from '../../interfaces/checkout.interface';

// Cobro con la cuenta de Mercado Pago de la sucursal; mientras no esté habilitado, validate lo rechaza.
const mercadoPagoStrategy = (label: string): PaymentStrategy => ({
    message: 'Pago recibido. Tu reserva está confirmada',
    validate: async ({ space }, transaction) => {
        if (!await MercadoPagoCredentialRepository.findBySucursalId(space.sucursal_id, transaction)) {
            throw new BadRequestError(`La sucursal no cobra con ${label}`);
        }
        throw new BadRequestError(`El pago con ${label} aún no está disponible. Elige otro método`);
    },
    movement: () => null,
});

export const yapeStrategy = mercadoPagoStrategy('Yape');
export const cardStrategy = mercadoPagoStrategy('tarjeta');
