import { BadRequestError } from '../../../../shared/errors/CustomErrors';
import type { PaymentType } from '../../../system/database/models';
import type { PaymentStrategy } from '../../interfaces/checkout.interface';
import { cashStrategy } from './cash.strategy';
import { manualAccountStrategy } from './manualAccount.strategy';
import { cardStrategy, yapeStrategy } from './mercadoPago.strategy';

const STRATEGIES: Record<string, PaymentStrategy> = {
    CASH: cashStrategy,
    PLIN: manualAccountStrategy,
    YAPE: yapeStrategy,
    CARD_ONLINE: cardStrategy,
};

export const resolvePaymentStrategy = (paymentType: PaymentType): PaymentStrategy => {
    const strategy = STRATEGIES[paymentType.code.trim().toUpperCase()];
    if (!strategy) throw new BadRequestError(`El pago con ${paymentType.name} no está disponible en el portal`);
    return strategy;
};
