import type { CreationAttributes, Transaction } from 'sequelize';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { Space } from '../../companys/database/models';
import type { PaymentType } from '../../system/database/models';
import type { PaymentMovement } from '../database/models';

export interface CheckoutInput {
    spacePublicId: string;
    paymentTypeId: number;
    proofNumber?: string;
}

// Lo que recibe la estrategia del método para validar y armar el cobro.
export interface CheckoutContext {
    space: Space;
    paymentType: PaymentType;
    amount: string;
    input: CheckoutInput;
    proof?: Express.Multer.File;
    user: AuthenticatedUser;
}

// Movimiento inicial que arma la estrategia; el pago, el tipo y el autor los pone el checkout.
export type MovementDraft = Omit<CreationAttributes<PaymentMovement>, 'payment_id' | 'payment_type_id' | 'user_create'>;

export interface PaymentStrategy {
    /** Mensaje para el cliente cuando el checkout termina. */
    message: string;
    /** Lanza un error si la sucursal no cobra con este método o faltan datos del cliente. */
    validate(context: CheckoutContext, transaction: Transaction): Promise<void>;
    /** Movimiento inicial del pago, o null si el dinero se recibe después. */
    movement(context: CheckoutContext): MovementDraft | null;
}
