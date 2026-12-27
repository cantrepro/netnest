import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { version } from '../../package.json';
import type { AssetRate } from '../types';

export const REQUEST_TIMEOUT_MS = 6500;
const MAX_PARALLEL_RATES = 4;

export type RateTarget = Pick<AssetRate, 'symbol' | 'kind'>;

export interface RateRefreshSuccess {
  symbol: string;
  rate: number;
  provider: string;
}

export interface RateRefreshFailure {
  symbol: string;
  reason: string;
}

export interface RateRefreshProgress {
  completed: number;
  total: number;
  symbol: string;
}

export interface RateRefreshResult {
  successes: RateRefreshSuccess[];
  failures: RateRefreshFailure[];
}

interface ProviderResult<T> {
  value: T;
  provider: string;
}

interface SecurityQuote {
  price: number;
  currency: string;
}

export type QuoteRequest = (url: string, responseType?: 'json' | 'text') => Promise<unknown>;

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const parseJson = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const asRecord = (value: unknown): Record<string, unknown> | null => {
  const parsed = parseJson(value);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : null;
};

const withTimeout = async <T,>(request: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request(controller.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('Request timed out'));
        }, REQUEST_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const quoteHeaders = (responseType: 'json' | 'text' = 'json', native = true) => {
  const headers: Record<string, string> = {
    Accept: responseType === 'json' ? 'application/json, text/plain, */*' : 'text/csv, text/plain, */*',
  };
  if (native) {
    headers['User-Agent'] = `Mozilla/5.0 (Linux; Android) AppleWebKit/537.36 NetNest/${version}`;
  }
  return headers;
};

export const defaultQuoteRequest: QuoteRequest = async (url, responseType = 'json') => {
  const response = await withTimeout((signal) =>
    CapacitorHttp.get({
      url,
      headers: quoteHeaders(responseType, Capacitor.isNativePlatform()),
      responseType,
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
      webFetchExtra: { cache: 'no-store', signal },
    }),
  );
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.data;
};

const firstSuccessful = async <T,>(
  providers: { name: string; fetch: () => Promise<T | null> }[],
): Promise<ProviderResult<T> | null> => {
  for (const provider of providers) {
    try {
      const value = await provider.fetch();
      if (value !== null) return { value, provider: provider.name };
    } catch {
      // A failed provider is expected; the next fallback gets a chance.
    }
  }
  return null;
};

const readYahooMeta = (raw: unknown): SecurityQuote | null => {
  const data = asRecord(raw);
  const chart = asRecord(data?.chart);
  const results = Array.isArray(chart?.result) ? chart.result : [];
  const result = asRecord(results[0]);
  const meta = asRecord(result?.meta);
  const indicators = asRecord(result?.indicators);
  const quoteRows = Array.isArray(indicators?.quote) ? indicators.quote : [];
  const firstQuote = asRecord(quoteRows[0]);
  const closes = Array.isArray(firstQuote?.close) ? firstQuote.close : [];
  const lastClose = [...closes].reverse().find(isPositiveNumber);
  const price = isPositiveNumber(meta?.regularMarketPrice) ? meta.regularMarketPrice : lastClose;
  if (!isPositiveNumber(price)) return null;
  return {
    price,
    currency: typeof meta?.currency === 'string' ? meta.currency.toUpperCase() : 'USD',
  };
};

const yahooUrl = (host: 'query1' | 'query2', symbol: string) =>
  `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;

const formatStooqDate = (date: Date) =>
  `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;

const readStooqClose = (raw: unknown): number | null => {
  if (typeof raw !== 'string' || raw.trimStart().startsWith('<')) return null;
  const lines = raw.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return null;
  const headers = lines[0].split(',').map((header) => header.trim().toLowerCase());
  const closeIndex = headers.indexOf('close');
  if (closeIndex < 0) return null;
  for (const line of lines.slice(1).reverse()) {
    const value = Number(line.split(',')[closeIndex]);
    if (isPositiveNumber(value)) return value;
  }
  return null;
};

const stooqUrl = (symbol: string) => {
  const end = new Date();
  const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
  const stooqSymbol = symbol.includes('.') ? symbol.toLowerCase() : `${symbol.toLowerCase()}.us`;
  return `https://stooq.com/q/d/l/?s=${encodeURIComponent(stooqSymbol)}&d1=${formatStooqDate(start)}&d2=${formatStooqDate(end)}&i=d`;
};

export const fetchCurrencyRate = async (
  from: string,
  to: string,
  request: QuoteRequest = defaultQuoteRequest,
): Promise<ProviderResult<number> | null> => {
  const source = from.toUpperCase();
  const target = to.toUpperCase();
  if (source === target) return { value: 1, provider: 'Base currency' };
  const sourceLower = source.toLowerCase();
  const targetLower = target.toLowerCase();

  return firstSuccessful<number>([
    {
      name: 'Frankfurter',
      fetch: async () => {
        const data = asRecord(
          await request(
            `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(source)}&symbols=${encodeURIComponent(target)}`,
          ),
        );
        const rates = asRecord(data?.rates);
        return isPositiveNumber(rates?.[target]) ? rates[target] : null;
      },
    },
    {
      name: 'Currency API · jsDelivr',
      fetch: async () => {
        const data = asRecord(
          await request(
            `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${encodeURIComponent(sourceLower)}.min.json`,
          ),
        );
        const rates = asRecord(data?.[sourceLower]);
        return isPositiveNumber(rates?.[targetLower]) ? rates[targetLower] : null;
      },
    },
    {
      name: 'Currency API · Cloudflare',
      fetch: async () => {
        const data = asRecord(
          await request(
            `https://latest.currency-api.pages.dev/v1/currencies/${encodeURIComponent(sourceLower)}.min.json`,
          ),
        );
        const rates = asRecord(data?.[sourceLower]);
        return isPositiveNumber(rates?.[targetLower]) ? rates[targetLower] : null;
      },
    },
    {
      name: 'Yahoo Finance FX',
      fetch: async () => {
        const quote = readYahooMeta(await request(yahooUrl('query1', `${source}${target}=X`)));
        return quote?.price ?? null;
      },
    },
    {
      name: 'Yahoo Finance FX backup',
      fetch: async () => {
        const quote = readYahooMeta(await request(yahooUrl('query2', `${source}${target}=X`)));
        return quote?.price ?? null;
      },
    },
  ]);
};

export const fetchSecurityQuote = async (
  symbol: string,
  request: QuoteRequest = defaultQuoteRequest,
): Promise<ProviderResult<SecurityQuote> | null> => {
  const encoded = encodeURIComponent(symbol.toUpperCase());

  return firstSuccessful<SecurityQuote>([
    {
      name: 'Stooq',
      fetch: async () => {
        const price = readStooqClose(await request(stooqUrl(symbol), 'text'));
        return price ? { price, currency: 'USD' } : null;
      },
    },
    {
      name: 'Yahoo Finance',
      fetch: async () => readYahooMeta(await request(yahooUrl('query1', symbol))),
    },
    {
      name: 'Yahoo Finance backup',
      fetch: async () => readYahooMeta(await request(yahooUrl('query2', symbol))),
    },
    {
      name: 'Nasdaq ETF',
      fetch: async () => {
        const data = asRecord(await request(`https://api.nasdaq.com/api/quote/${encoded}/info?assetclass=etf`));
        const quote = asRecord(asRecord(data?.data)?.primaryData);
        const price = Number(String(quote?.lastSalePrice ?? '').replace(/[^0-9.-]/g, ''));
        return isPositiveNumber(price) ? { price, currency: 'USD' } : null;
      },
    },
    {
      name: 'Nasdaq stock',
      fetch: async () => {
        const data = asRecord(await request(`https://api.nasdaq.com/api/quote/${encoded}/info?assetclass=stocks`));
        const quote = asRecord(asRecord(data?.data)?.primaryData);
        const price = Number(String(quote?.lastSalePrice ?? '').replace(/[^0-9.-]/g, ''));
        return isPositiveNumber(price) ? { price, currency: 'USD' } : null;
      },
    },
    {
      name: 'StockPrices.dev ETF',
      fetch: async () => {
        const data = asRecord(await request(`https://stockprices.dev/api/etfs/${encoded}`));
        const price = Number(data?.Price ?? data?.price);
        return isPositiveNumber(price) ? { price, currency: 'USD' } : null;
      },
    },
    {
      name: 'StockPrices.dev stock',
      fetch: async () => {
        const data = asRecord(await request(`https://stockprices.dev/api/stocks/${encoded}`));
        const price = Number(data?.Price ?? data?.price);
        return isPositiveNumber(price) ? { price, currency: 'USD' } : null;
      },
    },
  ]);
};

export const fetchLatestRates = async (
  rates: RateTarget[],
  baseCurrency: string,
  onProgress?: (progress: RateRefreshProgress) => void,
  request: QuoteRequest = defaultQuoteRequest,
): Promise<RateRefreshResult> => {
  const assets = rates.filter(({ symbol }) => symbol !== baseCurrency);
  // Share pending lookups, including failed conversions, for this refresh only.
  const fetchedFx = new Map<string, ReturnType<typeof fetchCurrencyRate>>();
  const getConversionRate = (currency: string) => {
    const key = currency.toUpperCase();
    let lookup = fetchedFx.get(key);
    if (!lookup) {
      lookup = fetchCurrencyRate(key, baseCurrency, request);
      fetchedFx.set(key, lookup);
    }
    return lookup;
  };

  const fetchAsset = async ({ symbol, kind }: RateTarget): Promise<RateRefreshSuccess | RateRefreshFailure> => {
    if (kind === 'currency') {
      const result = await getConversionRate(symbol);
      return result
        ? { symbol, rate: result.value, provider: result.provider }
        : { symbol, reason: 'No currency provider returned a valid rate' };
    }
    const quote = await fetchSecurityQuote(symbol, request);
    if (!quote) return { symbol, reason: 'No market provider returned a valid quote' };
    const conversion = await getConversionRate(quote.value.currency);
    const rate = conversion ? quote.value.price * conversion.value : NaN;
    return isPositiveNumber(rate)
      ? { symbol, rate, provider: quote.provider }
      : { symbol, reason: `Could not convert ${quote.value.currency} to ${baseCurrency}` };
  };

  // Report each completion immediately but keep summaries in portfolio order.
  const results: (RateRefreshSuccess | RateRefreshFailure)[] = [];
  let next = 0;
  let completed = 0;
  const worker = async () => {
    while (next < assets.length) {
      const index = next++;
      const result = await fetchAsset(assets[index]);
      results[index] = result;
      completed += 1;
      onProgress?.({ completed, total: assets.length, symbol: result.symbol });
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL_RATES, assets.length) }, worker));

  return {
    successes: results.filter((result) => 'rate' in result),
    failures: results.filter((result) => 'reason' in result),
  };
};

export const ratesAreDifferent = (current: number, incoming: number): boolean =>
  current !== incoming;
