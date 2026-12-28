import { BadRequestError } from '../../../../shared/errors/CustomErrors';
import { buildFileUrl } from '../../../../shared/middlewares/uploadMiddleware';
import * as PaymentAccountRepository from '../../../companys/repository/paymentAccount.repository';
import type { PaymentStrategy } from '../../interfaces/checkout.interface';

// Plin a la cuenta de la sucursal: el comprobante queda por aprobar hasta que el admin lo revise.
export const manualAccountStrategy: PaymentStrategy = {
    message: 'Reserva registrada. Tu comprobante está en revisión',
    validate: async ({ space, paymentType, input, proof }, transaction) => {
        if (!await PaymentAccountRepository.findBySucursalAndType(space.sucursal_id, paymentType.payment_type_id, transaction)) {
            throw new BadRequestError(`La sucursal no cobra con ${paymentType.name}`);
        }
        if (!proof) throw new BadRequestError('Adjunta la captura del comprobante de pago');
        if (!input.proofNumber) throw new BadRequestError('Ingresa el número de operación del comprobante');
    },
    movement: ({ amount, input, proof }) => ({
        channel: 'ONLINE', amount, status: 'AWAITING_APPROVAL', payment_date: null, received_by: null,
        payment_proof_url: buildFileUrl(proof), payment_proof_number: input.proofNumber,
    }),
};
