export type Currency = 'CUP' | 'MLC' | 'USD';
export const CURRENCIES: Currency[] = ['CUP', 'MLC', 'USD'];

const LOCALE = 'es-CU';

export function formatMoney({ amount, currency }: { amount: number; currency: Currency }): string {
  const value = new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${value} ${currency}`;
}

export function formatAmount(amount: number, currency: Currency): string {
  return formatMoney({ amount, currency });
}

export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[^\d.,-]/g, '').replace(/,/g, '.');
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? value : null;
}
