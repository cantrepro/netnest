import { describe, expect, it } from 'vitest';
import { createPortfolio } from '../../tests/fixtures/portfolio';
import { createInitialState } from '../data/initialState';
import { parseBackup, trackerReducer } from './TrackerContext';

describe('empty portfolio', () => {
  it('starts and resets with just a base currency and no financial history', () => {
    for (const state of [createInitialState(), trackerReducer(createPortfolio(), { type: 'RESET' })]) {
      expect(state).toMatchObject({
        holdings: [], transactions: [], snapshots: [],
        rates: [{ symbol: 'USD', kind: 'currency', rate: 1 }],
        settings: { baseCurrency: 'USD', privacyMode: false, theme: 'system' },
      });
      expect(parseBackup(JSON.parse(JSON.stringify(state)))).toEqual(state);
    }
  });

  it('can choose the first currency without inventing an exchange rate', () => {
    const state = createInitialState();
    const change = { type: 'CHANGE_BASE', payload: 'GBP' } as const;
    const next = trackerReducer(state, change);
    expect(next.settings.baseCurrency).toBe('GBP');
    expect(next.rates).toMatchObject([{ symbol: 'GBP', rate: 1 }]);
    expect(next.snapshots).toEqual([]);
    const saved = trackerReducer(state, {
      type: 'ADD_SNAPSHOT', payload: { id: 'first', date: '2025-01-01T00:00:00.000Z' },
    });
    expect(trackerReducer(saved, change)).toBe(saved);
    const funded = { ...state, holdings: [createPortfolio().holdings[5]] };
    expect(trackerReducer(funded, change)).toBe(funded);
    expect(trackerReducer(state, { ...change, payload: 'invalid' })).toBe(state);
  });
});

describe('backup preview', () => {
  it.each([1, 2, 3])('migrates version %i exports without changing balances', (schemaVersion) => {
    const state = createPortfolio();
    const { transactions: _omitted, ...legacy } = state;
    const backup = { app: 'NetNest', state: { ...legacy, schemaVersion } };
    expect(parseBackup(backup)).toEqual(state);
    expect(parseBackup(backup.state)).toEqual(state);
    expect(backup.state).not.toHaveProperty('transactions');
  });

  it('reads exported backups and raw portfolio state', () => {
    const state = createPortfolio();
    expect(parseBackup({ app: 'NetNest', state })).toEqual(state);
    expect(parseBackup(state)).toEqual(state);
  });

  it('previews legacy amounts without mutating the input', () => {
    const state = createPortfolio();
    const { illiquid_amount: _removed, ...snapshot } = state.snapshots[0];
    const legacy = { ...state, schemaVersion: 2, snapshots: [snapshot] };
    expect(parseBackup(legacy)).toEqual(state);
    expect(legacy.snapshots[0]).not.toHaveProperty('illiquid_amount');
  });

  it('rejects malformed data before offering to replace a portfolio', () => {
    const state = createPortfolio();
    expect(parseBackup({ state: {} })).toBeNull();
    for (const invalid of [
      { rates: [] },
      { schemaVersion: 5 },
      { settings: { ...state.settings, baseCurrency: 'ACME' } },
      { settings: { ...state.settings, privacyMode: 'false' } },
      { settings: { ...state.settings, theme: 'unknown' } },
      { rates: [{ ...state.rates[0], rate: 2 }, ...state.rates.slice(1)] },
      { holdings: [{ ...state.holdings[0], balance: -1 }] },
      { holdings: [{ ...state.holdings[0], note: {} }] },
      { snapshots: [{ ...state.snapshots[0], date: 'invalid' }] },
      { snapshots: [state.snapshots[0], state.snapshots[0]] },
    ]) {
      expect(parseBackup({ ...state, ...invalid })).toBeNull();
    }
  });
});
