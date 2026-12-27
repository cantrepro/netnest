import {
  fetchLatestRates,
  quoteHeaders,
  REQUEST_TIMEOUT_MS,
  type RateTarget,
} from './rateProviders';

// These bindings are provided by RateRefreshWorker, independently of the WebView.
declare function readInput(): string;
declare function reportProgress(completed: number, total: number, symbol: string): void;
declare function getQuote(url: string, accept: string, userAgent: string, timeout: number): Promise<string>;
declare function saveResult(result: string): void;

const { rates, baseCurrency }: { rates: RateTarget[]; baseCurrency: string } = JSON.parse(readInput());
const result = await fetchLatestRates(
  rates,
  baseCurrency,
  ({ completed, total, symbol }) => reportProgress(completed, total, symbol),
  (url, responseType) => {
    const headers = quoteHeaders(responseType);
    return getQuote(url, headers.Accept, headers['User-Agent'], REQUEST_TIMEOUT_MS);
  },
);
saveResult(JSON.stringify({ ...result, baseCurrency, date: new Date().toISOString() }));
