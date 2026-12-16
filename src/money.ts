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

/**
 * What a cloud register charges for a cart: tax goes on top only when the restaurant's prices exclude it,
 * rounded once in cents exactly like the server, so the screen, the change due and the stored order agree.
 */
export function withTax(subtotal: number, settings?: { tax_rate?: number; prices_include_tax?: boolean }): { tax: number; total: number } {
  const cents = Math.round(subtotal * 100);
  const rate = settings?.prices_include_tax === false ? Number(settings.tax_rate) || 0 : 0;
  const taxCents = Math.round((cents * rate) / 100);
  return { tax: taxCents / 100, total: (cents + taxCents) / 100 };
}
