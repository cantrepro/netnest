import { describe, expect, it, vi } from 'vitest';
import type { AssetRate } from '../types';
import {
  defaultQuoteRequest,
  fetchCurrencyRate,
  fetchLatestRates,
  fetchSecurityQuote,
  REQUEST_TIMEOUT_MS,
  type QuoteRequest,
  type RateRefreshProgress,
} from './rateProviders';

describe('rate provider fallbacks', () => {
  it('aborts a timed-out web request before moving to the next provider', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal('fetch', fetch);
    try {
      const timedOut = expect(defaultQuoteRequest('https://example.com/rate')).rejects.toThrow('Request timed out');
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      await timedOut;
      expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('tries currency providers in order and stops after the first valid response', async () => {
    const calls: string[] = [];
    const request: QuoteRequest = async (url) => {
      calls.push(url);
      if (url.includes('frankfurter')) throw new Error('Provider unavailable');
      if (url.includes('jsdelivr')) return { cad: { usd: 0.75 } };
      throw new Error('A later provider should not be called');
    };

    const result = await fetchCurrencyRate('CAD', 'USD', request);

    expect(result).toEqual({ value: 0.75, provider: 'Currency API · jsDelivr' });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('frankfurter');
    expect(calls[1]).toContain('jsdelivr');
  });

  it('falls back from an invalid Stooq response to Yahoo Finance', async () => {
    const calls: string[] = [];
    const request: QuoteRequest = async (url) => {
      calls.push(url);
      if (url.includes('stooq.com')) return '<html>Verification required</html>';
      if (url.includes('query1.finance.yahoo.com')) {
        return {
          chart: {
            result: [{ meta: { regularMarketPrice: 704.25, currency: 'USD' } }],
          },
        };
      }
      throw new Error('A later provider should not be called');
    };

    const result = await fetchSecurityQuote('ACME', request);

    expect(result).toEqual({
      value: { price: 704.25, currency: 'USD' },
      provider: 'Yahoo Finance',
    });
    expect(calls).toHaveLength(2);
  });

  it('keeps other results when every provider fails for one symbol', async () => {
    const rates: AssetRate[] = [
      {
        symbol: 'USD',
        name: 'US Dollar',
        kind: 'currency',
        rate: 1,
        color: '#000',
        updatedAt: '2025-02-02T00:00:00.000Z',
      },
      {
        symbol: 'BAD',
        name: 'Unavailable currency',
        kind: 'currency',
        rate: 2,
        color: '#111',
        updatedAt: '2025-02-02T00:00:00.000Z',
      },
      {
        symbol: 'ACME',
        name: 'Acme Index',
        kind: 'security',
        rate: 700,
        color: '#222',
        updatedAt: '2025-02-02T00:00:00.000Z',
      },
    ];
    const progress: string[] = [];
    const request: QuoteRequest = async (url) => {
      if (url.includes('ACME') && url.includes('query1.finance.yahoo.com')) {
        return {
          chart: {
            result: [{ meta: { regularMarketPrice: 705, currency: 'USD' } }],
          },
        };
      }
      if (url.includes('stooq.com')) return '<html>Unavailable</html>';
      return {};
    };

    const result = await fetchLatestRates(
      rates,
      'USD',
      ({ symbol }) => progress.push(symbol),
      request,
    );

    expect(result.failures).toEqual([
      expect.objectContaining({ symbol: 'BAD' }),
    ]);
    expect(result.successes).toEqual([
      { symbol: 'ACME', rate: 705, provider: 'Yahoo Finance' },
    ]);
    expect(progress.sort()).toEqual(['ACME', 'BAD']);
  });
});

describe('parallel rate refresh', () => {
  it('overlaps currency and security requests and shares an in-flight conversion', async () => {
    const progress: RateRefreshProgress[] = [];
    let finishFx!: (value: unknown) => void;
    const fx = new Promise((resolve) => { finishFx = resolve; });
    const request = vi.fn<QuoteRequest>(async (url) => {
      if (url.includes('frankfurter')) return fx;
      if (url.includes('stooq')) return 'Date,Close\n2025-02-02,100';
      return {};
    });
    const refresh = fetchLatestRates([
      { symbol: 'EUR', kind: 'currency' },
      { symbol: 'USD', kind: 'currency' },
      { symbol: 'ACME', kind: 'security' },
      { symbol: 'NOVA', kind: 'security' },
    ], 'EUR', (event) => progress.push(event), request);

    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[0][0]).toContain('base=USD&symbols=EUR');
    expect(request.mock.calls[1][0]).toContain('acme.us');
    expect(request.mock.calls[2][0]).toContain('nova.us');
    expect(progress).toEqual([]);
    finishFx({ rates: { EUR: 0.9 } });
    const result = await refresh;

    expect(request).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      successes: [
        { symbol: 'USD', rate: 0.9, provider: 'Frankfurter' },
        { symbol: 'ACME', rate: 90, provider: 'Stooq' },
        { symbol: 'NOVA', rate: 90, provider: 'Stooq' },
      ],
      failures: [],
    });
    expect(progress.map(({ completed, total }) => [completed, total])).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('limits concurrent requests and starts queued work without waiting for the slowest asset', async () => {
    const symbols = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF'];
    const progress: RateRefreshProgress[] = [];
    const finish: (() => void)[] = [];
    const request: QuoteRequest = () => new Promise((resolve) => {
      finish.push(() => resolve({ rates: { USD: 2 } }));
    });
    const refresh = fetchLatestRates(
      symbols.map((symbol) => ({ symbol, kind: 'currency' })),
      'USD',
      (event) => progress.push(event),
      request,
    );
    expect(finish).toHaveLength(4);
    finish[2]();
    await vi.waitFor(() => expect(finish).toHaveLength(5));
    expect(progress).toEqual([{ completed: 1, total: 6, symbol: 'CCC' }]);
    finish[4]();
    await vi.waitFor(() => expect(finish).toHaveLength(6));
    for (const i of [5, 1, 3, 0]) finish[i]();
    const result = await refresh;
    expect(result.successes.map(({ symbol }) => symbol)).toEqual(symbols);
    expect(progress.map(({ symbol }) => symbol)).toEqual(['CCC', 'EEE', 'FFF', 'BBB', 'DDD', 'AAA']);
    expect(progress.map(({ completed }) => completed)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('does not retry the same failed conversion for each dependent investment', async () => {
    const request = vi.fn<QuoteRequest>(async (url) => {
      if (url.includes('stooq')) return 'Date,Close\n2025-02-02,100';
      throw new Error('FX unavailable');
    });
    const result = await fetchLatestRates([
      { symbol: 'ACME', kind: 'security' },
      { symbol: 'BOND', kind: 'security' },
    ], 'EUR', undefined, request);
    expect(request.mock.calls.filter(([url]) => url.includes('frankfurter'))).toHaveLength(1);
    expect(result.successes).toEqual([]);
    expect(result.failures).toEqual([
      { symbol: 'ACME', reason: 'Could not convert USD to EUR' },
      { symbol: 'BOND', reason: 'Could not convert USD to EUR' },
    ]);
  });

  it('skips the base currency without calling providers or emitting progress', async () => {
    const request = vi.fn<QuoteRequest>();
    const progress = vi.fn();
    const result = await fetchLatestRates([{ symbol: 'USD', kind: 'currency' }], 'USD', progress, request);
    expect(result).toEqual({ successes: [], failures: [] });
    expect(progress).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
