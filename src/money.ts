// The restaurant's currency: from the signed-in session, or the offline register's own setting.
let currency = 'USD';

export function setCurrency(code?: string | null): void {
  currency = code || localStorage.getItem('merchantgo.currency') || 'USD';
}

// Currencies of the markets MerchantGo is sold in first; pickers also list the saved one.
export const COMMON_CURRENCIES = ['MXN', 'USD', 'EUR', 'COP', 'ARS', 'CLP', 'PEN', 'BRL', 'GTQ', 'CAD', 'GBP', 'JPY', 'RUB'];

/** Formats an amount in the restaurant's currency and the system's number style. */
export function money(amount: number | string): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount) || 0);
}
