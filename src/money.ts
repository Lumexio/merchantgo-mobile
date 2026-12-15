// The restaurant's currency: from the signed-in session, or the offline register's own setting.
let currency = 'USD';

export function setCurrency(code?: string | null): void {
  currency = code || localStorage.getItem('merchantgo.currency') || 'USD';
}

/** Formats an amount in the restaurant's currency and the system's number style. */
export function money(amount: number | string): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount) || 0);
}
