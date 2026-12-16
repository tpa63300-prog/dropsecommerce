import type { Currency } from '../types/erp.ts';

export const DEFAULT_EUR_CURRENCY: Currency = {
  id: 0,
  isoCode: 'EUR',
  name: 'Euro',
  symbol: '€',
  exchangeRate: 1,
  decimals: 2,
  symbolPosition: 'after',
  isDefault: true,
  isActive: true,
  sortOrder: 0,
  lastRateUpdatedAt: new Date().toISOString(),
};

export function findCurrency(currencies: Currency[] | undefined, isoCode?: string): Currency {
  const list = currencies || [];
  if (isoCode) {
    const exact = list.find((c) => c.isoCode.toUpperCase() === isoCode.toUpperCase());
    if (exact) return exact;
  }
  const def = list.find((c) => c.isDefault);
  return def || DEFAULT_EUR_CURRENCY;
}

export function convertFromDefault(
  amountInDefault: number,
  targetCurrency: Currency | undefined | null,
  defaultCurrency?: Currency | null
): number {
  const amt = Number(amountInDefault) || 0;
  if (!targetCurrency) return amt;
  const baseRate = defaultCurrency && defaultCurrency.exchangeRate > 0 ? defaultCurrency.exchangeRate : 1;
  const targetRate = targetCurrency.exchangeRate > 0 ? targetCurrency.exchangeRate : 1;
  return (amt / baseRate) * targetRate;
}

export function convertBetweenCurrencies(
  amount: number,
  fromIso: string,
  toIso: string,
  currencies: Currency[] | undefined
): number {
  const amt = Number(amount) || 0;
  if (fromIso.toUpperCase() === toIso.toUpperCase()) return amt;
  const fromCur = findCurrency(currencies, fromIso);
  const toCur = findCurrency(currencies, toIso);
  const fromRate = fromCur.exchangeRate > 0 ? fromCur.exchangeRate : 1;
  const toRate = toCur.exchangeRate > 0 ? toCur.exchangeRate : 1;
  return (amt / fromRate) * toRate;
}

export function formatMoney(
  amount: number,
  currency?: Currency | null,
  options?: { convertFromEur?: boolean; defaultCurrency?: Currency | null }
): string {
  const cur = currency || DEFAULT_EUR_CURRENCY;
  const raw = options?.convertFromEur
    ? convertFromDefault(amount, cur, options?.defaultCurrency)
    : Number(amount) || 0;
  const decimals = Number.isInteger(cur.decimals) ? Math.max(0, Math.min(4, cur.decimals)) : 2;
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(raw);
  if (cur.symbolPosition === 'before') {
    return `${cur.symbol}${formatted}`;
  }
  return `${formatted} ${cur.symbol}`;
}

export function formatDualCurrencyPreview(
  amountEur: number,
  secondaryIso: string,
  currencies: Currency[] | undefined
): string {
  const eurStr = formatMoney(amountEur, findCurrency(currencies, 'EUR'));
  if (!secondaryIso || secondaryIso.toUpperCase() === 'EUR') return eurStr;
  const sec = findCurrency(currencies, secondaryIso);
  if (!sec || sec.isoCode === 'EUR') return eurStr;
  const converted = convertFromDefault(amountEur, sec, findCurrency(currencies, 'EUR'));
  return `${eurStr} (≈ ${formatMoney(converted, sec)})`;
}

export function formatDualEurUsd(
  amountEur: number,
  currencies?: Currency[]
): string {
  return formatDualCurrencyPreview(amountEur, 'USD', currencies);
}
