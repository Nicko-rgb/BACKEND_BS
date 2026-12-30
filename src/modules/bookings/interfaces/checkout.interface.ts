import type { CreationAttributes, Transaction } from 'sequelize';
import type { AuthenticatedUser } from '../../../shared/types/auth';
import type { Space } from '../../companys/database/models';
import type { PaymentType } from '../../system/database/models';
import type { PaymentMovement } from '../database/models';

// Método de pago y datos que manda el cliente, en el checkout o al pagar el saldo.
export interface PaymentDetailsInput {
    paymentTypeId: number;
    /** Monto a pagar ahora. Checkout: sin él se paga el total, menor al total = adelanto. Saldo: sin él se paga lo que falta. */
    amount?: number;
    proofNumber?: string;
    /** Token de un solo uso que generó el SDK de Mercado Pago (Yape o tarjeta). */
    token?: string;
    paymentMethodId?: string;
    installments?: number;
    issuerId?: string;
    payerEmail?: string;
}

export interface CheckoutInput extends PaymentDetailsInput {
    spacePublicId: string;
}

// Lo que recibe la estrategia del método para validar y armar el cobro.
export interface PaymentContext {
    space: Space;
    paymentType: PaymentType;
    /** Total del pago (todas las reservas). */
    total: string;
    /** Lo que se cobra ahora: el total o un adelanto. */
    amount: string;
    input: PaymentDetailsInput;
    proof?: Express.Multer.File;
    user: AuthenticatedUser;
    /** external_reference del cobro en línea: une el movimiento con el pago de Mercado Pago. */
    reference: string;
}

export type GatewayStatus = 'PAID' | 'FAILED' | 'IN_PROCESS';

// Resultado de un cobro en línea, ya traducido desde la pasarela.
export interface GatewayOutcome {
    status: GatewayStatus;
    gatewayPaymentId: string | null;
    detail: string | null;
    fee: string;
    response: unknown;
}

// Movimiento que arma la estrategia; el pago, el tipo, el origen y el autor los pone el servicio.
export type MovementDraft = Omit<CreationAttributes<PaymentMovement>, 'payment_id' | 'payment_type_id' | 'origin' | 'user_create'>;

export interface PaymentStrategy {
    /** Mensaje para el cliente cuando el checkout termina. */
    message: string;
    /** Lanza un error si la sucursal no cobra con este método o faltan datos del cliente. */
    validate(context: PaymentContext, transaction: Transaction): Promise<void>;
    /** Movimiento inicial del pago, o null si el dinero se recibe después. */
    movement(context: PaymentContext): MovementDraft | null;
    /** Solo pasarelas: cobra fuera de la transacción, después de asegurar las reservas. */
    charge?(context: PaymentContext): Promise<GatewayOutcome>;
}
