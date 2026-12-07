const CARD_BRAND_LABELS: Record<string, string> = {
    visa: 'Visa', debvisa: 'Visa', master: 'Mastercard', debmaster: 'Mastercard',
    amex: 'American Express', diners: 'Diners Club',
};

const CARD_TYPE_LABELS: Record<string, string> = { credit_card: 'crédito', debit_card: 'débito', prepaid_card: 'prepago' };

// Ej.: "Visa crédito •••• 6176".
export const formatPaymentCard = (brand: string | null, type: string | null, lastFour: string | null): string => {
    const name = brand ? CARD_BRAND_LABELS[brand] ?? brand : 'Tarjeta';
    const kind = type ? CARD_TYPE_LABELS[type] ?? '' : '';
    return `${[name, kind].filter(Boolean).join(' ')} •••• ${lastFour ?? '----'}`;
};
