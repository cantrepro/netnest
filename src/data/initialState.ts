import type { AssetRate, TrackerSettings, TrackerState } from '../types';

const fallbackCurrencies = ['AUD', 'BRL', 'CAD', 'CHF', 'CNY', 'EUR', 'GBP', 'INR', 'JPY', 'NZD', 'USD'];
const currencyNames = typeof Intl.DisplayNames === 'function'
  ? new Intl.DisplayNames('en', { type: 'currency' })
  : undefined;

export const initialCurrencies = (Intl.supportedValuesOf?.('currency') ?? fallbackCurrencies)
  .map((symbol) => ({ symbol, name: currencyNames?.of(symbol) ?? symbol }));

export const canChooseInitialCurrency = (state: TrackerState) =>
  state.rates.length === 1 && !state.holdings.length && !state.snapshots.length && !state.transactions.length;

export const baseRate = (symbol: string, name: string): AssetRate => ({
  symbol, name, kind: 'currency', rate: 1, color: '#3f8f70', updatedAt: new Date().toISOString(),
});

export const defaultSettings: Readonly<TrackerSettings> = {
  baseCurrency: 'USD',
  privacyMode: false,
  compactNumbers: false,
  includeIlliquid: false,
  theme: 'system',
};

export const createInitialState = (): TrackerState => ({
  schemaVersion: 4,
  rates: [baseRate('USD', 'US Dollar')],
  holdings: [],
  transactions: [],
  snapshots: [],
  settings: { ...defaultSettings },
});
