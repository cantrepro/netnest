import { describe, expect, it } from 'vitest';
import { createPortfolio } from '../../tests/fixtures/portfolio';
import {
  formatChangePercent,
  getCategoryAllocation,
  getHoldingValue,
  getNetWorth,
  getNetWorthBreakdown,
  getSnapshotValue,
} from './calculations';
import { trackerReducer } from '../state/TrackerContext';

describe('net worth calculations', () => {
  it('distinguishes small changes from a flat balance', () => {
    expect(formatChangePercent(0)).toBe('0.0%');
    expect(formatChangePercent(0.041)).toBe('+0.04%');
    expect(formatChangePercent(-0.001)).toBe('Down <0.01%');
    expect(formatChangePercent(2.76)).toBe('+2.8%');
  });

  it('sums cash and investments in the base currency', () => {
    const state = createPortfolio();
    expect(getNetWorth(state.holdings, state.rates)).toBeCloseTo(33574.375, 4);
  });

  it('uses the selected symbol rate for each holding', () => {
    const state = createPortfolio();
    const acme = state.holdings.find((holding) => holding.id === 'index');
    expect(acme).toBeDefined();
    expect(getHoldingValue(acme!, state.rates)).toBeCloseTo(10125, 2);
  });

  it('allocations add back up to net worth', () => {
    const state = createPortfolio();
    const allocationTotal = getCategoryAllocation(state.holdings, state.rates).reduce(
      (sum, slice) => sum + slice.value,
      0,
    );
    expect(allocationTotal).toBeCloseTo(getNetWorth(state.holdings, state.rates), 6);
  });

  it('subtracts liabilities from net worth', () => {
    const state = createPortfolio();
    state.holdings.push({
      id: 'debt',
      name: 'Credit card',
      symbol: 'USD',
      balance: 2500,
      category: 'Liabilities',
      updatedAt: new Date().toISOString(),
    });
    expect(getNetWorth(state.holdings, state.rates)).toBeCloseTo(31074.375, 4);
  });

  it('excludes illiquid holdings unless the preference is enabled', () => {
    const state = createPortfolio();
    const originalTotal = getNetWorth(state.holdings, state.rates);
    state.holdings.push({
      id: 'home',
      name: 'Home equity',
      symbol: 'USD',
      balance: 125000,
      category: 'Illiquid',
      updatedAt: new Date().toISOString(),
    });

    expect(getNetWorth(state.holdings, state.rates)).toBeCloseTo(originalTotal, 6);
    expect(getNetWorth(state.holdings, state.rates, true)).toBeCloseTo(
      originalTotal + 125000,
      6,
    );
    expect(getNetWorthBreakdown(state.holdings, state.rates)).toMatchObject({
      amount: originalTotal,
      illiquid_amount: 125000,
    });
    expect(getCategoryAllocation(state.holdings, state.rates)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'Illiquid' })]),
    );
    expect(getCategoryAllocation(state.holdings, state.rates, true)).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'Illiquid', value: 125000 })]),
    );
  });

  it('applies a batch of fetched rates with exactly one snapshot', () => {
    const state = createPortfolio();
    state.holdings.push({
      id: 'property',
      name: 'Property',
      symbol: 'USD',
      balance: 125000,
      category: 'Illiquid',
      updatedAt: '2025-02-02T00:00:00.000Z',
    });
    state.settings.includeIlliquid = true;
    const next = trackerReducer(state, {
      type: 'APPLY_RATE_REFRESH',
      payload: {
        baseCurrency: 'USD',
        updates: [
          { symbol: 'CAD', rate: 0.6, provider: 'Test FX' },
          { symbol: 'ACME', rate: 710, provider: 'Test market' },
        ],
        id: 'snapshot-rates',
        date: '2025-02-02T12:00:00.000Z',
      },
    });

    expect(next.rates.find(({ symbol }) => symbol === 'CAD')?.rate).toBe(0.6);
    expect(next.rates.find(({ symbol }) => symbol === 'ACME')?.rate).toBe(710);
    expect(next.snapshots).toHaveLength(state.snapshots.length + 1);
    expect(next.snapshots.at(-1)).toMatchObject({
      id: 'snapshot-rates',
      label: 'Rates updated',
    });
    expect(next.snapshots.at(-1)?.amount).toBeCloseTo(
      getNetWorth(next.holdings, next.rates, false),
      6,
    );
    expect(next.snapshots.at(-1)?.illiquid_amount).toBe(125000);
    expect(getSnapshotValue(next.snapshots.at(-1)!, true)).toBeCloseTo(
      getNetWorth(next.holdings, next.rates, true),
      6,
    );
  });

  it('saves liquid and illiquid snapshot amounts separately regardless of the display setting', () => {
    const state = createPortfolio();
    state.settings.includeIlliquid = false;
    state.holdings.push({
      id: 'property',
      name: 'Property',
      symbol: 'USD',
      balance: 80000,
      category: 'Illiquid',
      updatedAt: '2025-02-02T00:00:00.000Z',
    });
    const next = trackerReducer(state, {
      type: 'ADD_SNAPSHOT',
      payload: {
        id: 'manual-split',
        date: '2025-02-02T13:00:00.000Z',
        label: 'Manual snapshot',
      },
    });

    expect(next.snapshots.at(-1)?.amount).toBeCloseTo(
      getNetWorth(state.holdings, state.rates, false),
      6,
    );
    expect(next.snapshots.at(-1)?.illiquid_amount).toBe(80000);
  });

  it('does not create a snapshot when fetched values are unchanged', () => {
    const state = createPortfolio();
    const cad = state.rates.find(({ symbol }) => symbol === 'CAD')!;
    const next = trackerReducer(state, {
      type: 'APPLY_RATE_REFRESH',
      payload: {
        baseCurrency: 'USD',
        updates: [{ symbol: 'CAD', rate: cad.rate, provider: 'Test FX' }],
        id: 'unused-snapshot',
        date: '2025-02-02T12:00:00.000Z',
      },
    });

    expect(next.snapshots).toHaveLength(state.snapshots.length);
    expect(next.rates.find(({ symbol }) => symbol === 'CAD')?.updatedAt).toBe(
      '2025-02-02T12:00:00.000Z',
    );
  });

  it('preserves portfolio value when changing the base currency', () => {
    const state = createPortfolio();
    state.snapshots[0].illiquid_amount = 1100;
    const usdTotal = getNetWorth(state.holdings, state.rates);
    const eurState = trackerReducer(state, { type: 'CHANGE_BASE', payload: 'EUR' });

    expect(eurState.settings.baseCurrency).toBe('EUR');
    expect(eurState.rates.find(({ symbol }) => symbol === 'EUR')?.rate).toBeCloseTo(1, 8);
    expect(getNetWorth(eurState.holdings, eurState.rates)).toBeCloseTo(usdTotal / 1.1, 6);
    expect(eurState.snapshots[0].amount).toBeCloseTo(state.snapshots[0].amount / 1.1, 6);
    expect(eurState.snapshots[0].illiquid_amount).toBeCloseTo(1000, 6);
  });

  it('keeps snapshot fields separate when displaying and exporting them', () => {
    const state = createPortfolio();
    const snapshot = {
      id: 'split-snapshot',
      date: '2025-02-02T12:00:00.000Z',
      amount: 100000,
      illiquid_amount: 75000,
      label: 'Split values',
    };

    expect(getSnapshotValue(snapshot, false)).toBe(100000);
    expect(getSnapshotValue(snapshot, true)).toBe(175000);

    const exported = JSON.parse(JSON.stringify({ ...state, snapshots: [snapshot] }));
    expect(exported.snapshots[0]).toMatchObject({
      amount: 100000,
      illiquid_amount: 75000,
    });
  });

  it('updates and deletes snapshots without changing their split values', () => {
    const state = createPortfolio();
    const updated = trackerReducer(state, {
      type: 'UPDATE_SNAPSHOT',
      payload: {
        ...state.snapshots[0],
        label: 'Edited checkpoint',
        amount: 90000,
        illiquid_amount: 40000,
      },
    });

    expect(updated.snapshots[0]).toMatchObject({
      label: 'Edited checkpoint',
      amount: 90000,
      illiquid_amount: 40000,
    });
    const removed = trackerReducer(updated, {
      type: 'REMOVE_SNAPSHOT',
      payload: updated.snapshots[0].id,
    });
    expect(removed.snapshots).toHaveLength(0);
  });
});
