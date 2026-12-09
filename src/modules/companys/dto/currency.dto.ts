interface CurrencySource {
    iso_currency: string;
    currency: string;
    currency_simbol: string;
}

// Moneda del país de una sucursal
export const toCurrencyDto = (country?: CurrencySource | null) => (country ? {
    code: country.iso_currency,
    name: country.currency,
    symbol: country.currency_simbol,
} : null);
