// ============================================================================
// MaybeWe — Real-Time Currency Exchange & Trip Budget Converter Service
// Powered by Frankfurter API (European Central Bank data) (public-apis)
// Zero API keys required • HTTPS & CORS enabled • Real-time rates
// ============================================================================

import safeStorage from './safeStorage.js';

const CURRENCY_CACHE_KEY = '@maybewe_exchange_rates_v1';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours cache

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', flag: '🇮🇳' },
  { code: 'USD', symbol: '$', name: 'US Dollar', flag: '🇺🇸' },
  { code: 'EUR', symbol: '€', name: 'Euro', flag: '🇪🇺' },
  { code: 'GBP', symbol: '£', name: 'British Pound', flag: '🇬🇧' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', flag: '🇦🇺' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', flag: '🇨🇦' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', flag: '🇸🇬' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', flag: '🇯🇵' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht', flag: '🇹🇭' },
];

/**
 * Resilient baseline rates against 1 USD (used when offline or on first load)
 */
export const FALLBACK_RATES_BASE_USD = {
  USD: 1.0,
  INR: 93.3,
  EUR: 0.91,
  GBP: 0.76,
  AUD: 1.52,
  CAD: 1.38,
  SGD: 1.34,
  JPY: 154.2,
  THB: 35.8,
};

/**
 * Fetch latest official exchange rates from Frankfurter API
 */
export async function getExchangeRates(baseCurrency = 'USD') {
  try {
    const cached = await safeStorage.getItem(CURRENCY_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.data &&
        typeof parsed.data === 'object' &&
        parsed.data.rates &&
        typeof parsed.data.rates === 'object' &&
        Date.now() - parsed.timestamp < CACHE_TTL_MS
      ) {
        return parsed.data;
      }
    }
  } catch {}

  try {
    const targetCodes = SUPPORTED_CURRENCIES.map(c => c.code).filter(c => c !== 'USD').join(',');
    const url = `https://api.frankfurter.dev/v1/latest?from=USD&to=${targetCodes}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      if (data && typeof data === 'object' && data.rates && typeof data.rates === 'object' && Object.keys(data.rates).length > 0) {
        const rates = { ...data.rates, USD: 1.0 };
        const result = {
          base: 'USD',
          date: data.date || new Date().toISOString().split('T')[0],
          rates,
          isLive: true,
        };

        safeStorage.setItem(CURRENCY_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), data: result })).catch(() => {});
        return result;
      }
    }
  } catch (err) {
    // Fallback to static base
  }

  return {
    base: 'USD',
    date: new Date().toISOString().split('T')[0],
    rates: FALLBACK_RATES_BASE_USD,
    isFallback: true,
  };
}

/**
 * Convert an amount from one currency to another using exchange rates
 */
export function convertCurrency(amount, fromCode, toCode, ratesData = FALLBACK_RATES_BASE_USD) {
  const num = parseFloat(amount);
  if (isNaN(num) || num < 0) return 0;
  if (fromCode === toCode) return num;

  // Resilient rate resolution: safely handles null, undefined, malformed objects, empty dicts
  let ratesMap = FALLBACK_RATES_BASE_USD;
  if (ratesData && typeof ratesData === 'object') {
    if (ratesData.rates && typeof ratesData.rates === 'object') {
      ratesMap = ratesData.rates;
    } else {
      ratesMap = ratesData;
    }
  }

  const fromRateToUSD = Number(ratesMap?.[fromCode]) || Number(FALLBACK_RATES_BASE_USD[fromCode]) || 1;
  const toRateToUSD = Number(ratesMap?.[toCode]) || Number(FALLBACK_RATES_BASE_USD[toCode]) || 1;

  // Convert: from -> USD -> to
  const inUSD = fromCode === 'USD' ? num : num / fromRateToUSD;
  const converted = toCode === 'USD' ? inUSD : inUSD * toRateToUSD;

  return Math.round(converted * 100) / 100;
}

/**
 * Formats currency nicely with its standard symbol
 */
export function formatCurrencyValue(amount, currencyCode) {
  const meta = SUPPORTED_CURRENCIES.find(c => c.code === currencyCode) || { symbol: '', code: currencyCode };
  const val = Number(amount || 0);

  if (currencyCode === 'INR') {
    return `${meta.symbol}${Math.round(val).toLocaleString('en-IN')}`;
  }

  return `${meta.symbol}${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Calculate per-person split in INR and foreign currency
 */
export function calculateSplitBill(totalAmountINR, numTravelers = 1, foreignCode = 'USD', rates = FALLBACK_RATES_BASE_USD) {
  const travelers = Math.max(1, parseInt(numTravelers, 10) || 1);
  const total = Math.max(0, parseFloat(totalAmountINR) || 0);

  const perPersonINR = Math.round(total / travelers);
  const totalForeign = convertCurrency(total, 'INR', foreignCode, rates);
  const perPersonForeign = convertCurrency(perPersonINR, 'INR', foreignCode, rates);

  return {
    totalINR: total,
    perPersonINR,
    totalForeign,
    perPersonForeign,
    formattedPerPersonINR: formatCurrencyValue(perPersonINR, 'INR'),
    formattedPerPersonForeign: formatCurrencyValue(perPersonForeign, foreignCode),
    travelers,
  };
}
