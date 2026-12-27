/// <reference types="vitest/jsdom" />
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPortfolio } from '../../tests/fixtures/portfolio';
import { getNetWorthBreakdown } from '../domain/calculations';
import type { TrackerState } from '../types';
import { TrackerProvider, useTracker } from './TrackerContext';

const native = vi.hoisted(() => ({
  pending: vi.fn(),
  refresh: vi.fn(),
  acknowledge: vi.fn(),
  addListener: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android' },
  CapacitorHttp: { get: vi.fn() },
  registerPlugin: (name: string) => name === 'RateRefresh' ? native : undefined,
}));

const storageKey = 'netnest.tracker.v1';
const savedState = (): TrackerState => JSON.parse(localStorage.getItem(storageKey)!);
const completed = {
  id: 'work-id',
  date: '2026-10-11T12:00:00.000Z',
  baseCurrency: 'USD',
  successes: [{ symbol: 'ACME', rate: 710, provider: 'Stooq' }],
  failures: [{ symbol: 'CAD', reason: 'No valid rate' }],
};

describe('Android rate updates', () => {
  let root: Root;
  let tracker: ReturnType<typeof useTracker>;

  function Probe() {
    tracker = useTracker();
    return null;
  }

  const mount = async () => {
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<StrictMode><TrackerProvider><Probe /></TrackerProvider></StrictMode>));
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('localStorage', jsdom.window.localStorage);
    localStorage.clear();
    localStorage.setItem('netnest.tracker.v1', JSON.stringify(createPortfolio()));
    vi.resetAllMocks();
    native.pending.mockResolvedValue({ pending: false });
    native.acknowledge.mockResolvedValue(undefined);
    native.addListener.mockResolvedValue({ remove: native.remove });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts one job, reports progress, and acknowledges after saving the batch', async () => {
    let finish!: (result: typeof completed) => void;
    native.refresh.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    let savedAtAcknowledgement: TrackerState | undefined;
    native.acknowledge.mockImplementation(async () => { savedAtAcknowledgement = savedState(); });
    await mount();
    expect(native.refresh).not.toHaveBeenCalled();
    let operation!: Promise<void>;
    await act(async () => {
      operation = tracker.refreshRates();
      expect(tracker.refreshRates()).toBe(operation);
    });
    expect(native.refresh).toHaveBeenCalledOnce();
    expect(native.refresh).toHaveBeenCalledWith({
      rates: createPortfolio().rates.map(({ symbol, kind }) => ({ symbol, kind })),
      baseCurrency: 'USD',
    });
    const progress = native.addListener.mock.calls[0][1];
    await act(async () => progress({ completed: 1, total: 8, symbol: 'ACME' }));
    expect(tracker.rateRefresh).toMatchObject({ isRefreshing: true, completed: 1, total: 8 });
    expect(native.acknowledge).not.toHaveBeenCalled();
    await act(async () => {
      finish(completed);
      await operation;
    });
    expect(native.remove).toHaveBeenCalledOnce();
    expect(native.acknowledge).toHaveBeenCalledWith({ id: completed.id });
    expect(savedAtAcknowledgement?.snapshots).toHaveLength(2);
    expect(savedAtAcknowledgement?.snapshots.at(-1)).toMatchObject({
      date: completed.date, label: 'Rates updated',
    });
    expect(tracker.rateRefresh.isRefreshing).toBe(false);
    expect(tracker.rateRefresh.message).toContain('Couldn’t update CAD');
  });

  it('reattaches on launch and does not duplicate the snapshot if delivery is replayed', async () => {
    native.pending.mockResolvedValue({ pending: true });
    native.refresh.mockResolvedValue(completed);
    await mount();
    expect(native.refresh).toHaveBeenCalledOnce();
    expect(savedState().rates.find(({ symbol }) => symbol === 'ACME')).toMatchObject({
      rate: 710, updatedAt: completed.date,
    });
    expect(savedState().snapshots).toHaveLength(2);
    await act(async () => root.unmount());
    await mount();
    expect(native.refresh).toHaveBeenCalledTimes(2);
    expect(savedState().snapshots).toHaveLength(2);
  });

  it('keeps a transfer posted during refresh and uses the new holdings in the snapshot', async () => {
    let finish!: (result: typeof completed) => void;
    native.refresh.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await mount();
    let operation!: Promise<void>;
    await act(async () => { operation = tracker.refreshRates(); });
    const sale = {
      type: 'transfer', status: 'posted', date: completed.date, category: 'Sell investment',
      holdingId: 'index', amount: 0.5, toHoldingId: 'checking', toAmount: 350,
    } as const;
    await act(() => tracker.addTransaction(sale));
    const beforeRefresh = savedState();
    expect(beforeRefresh.holdings[2].balance).toBe(40);
    expect(beforeRefresh.holdings[5].balance).toBe(2750);
    expect(beforeRefresh.transactions[0]).toMatchObject({ ...sale, rate: 250 });
    await act(async () => {
      finish(completed);
      await operation;
    });
    const afterRefresh = savedState();
    expect(afterRefresh.transactions).toEqual(beforeRefresh.transactions);
    expect(afterRefresh.holdings).toEqual(beforeRefresh.holdings);
    expect(afterRefresh.snapshots.at(-1)).toMatchObject(
      getNetWorthBreakdown(beforeRefresh.holdings, afterRefresh.rates),
    );
    await act(async () => root.unmount());
    await mount();
    expect(savedState()).toEqual(afterRefresh);
    const { id } = afterRefresh.transactions[0];
    await act(() => tracker.updateTransaction(id, { ...sale, toAmount: 349.5 }));
    expect(savedState().holdings[5].balance).toBe(2749.5);
    expect(savedState().transactions[0].rate).toBe(250);
    await act(() => tracker.removeTransaction(id));
    expect(savedState().holdings.map(({ balance }) => balance))
      .toEqual(createPortfolio().holdings.map(({ balance }) => balance));
    expect(savedState().snapshots).toEqual(afterRefresh.snapshots);
  });

  it('discards a pending result for a different base currency', async () => {
    native.pending.mockResolvedValue({ pending: true });
    native.refresh.mockResolvedValue({ ...completed, baseCurrency: 'EUR' });
    await mount();
    expect(savedState()).toEqual(createPortfolio());
    expect(tracker.rateRefresh.message).toContain('base currency changed');
    expect(native.acknowledge).toHaveBeenCalledWith({ id: completed.id });
  });

  it('does not schedule Android work for a portfolio with only the base currency', async () => {
    const portfolio = createPortfolio();
    localStorage.setItem(storageKey, JSON.stringify({ ...portfolio, holdings: [], rates: [portfolio.rates[0]] }));
    await mount();
    await act(() => tracker.refreshRates());
    expect(native.refresh).not.toHaveBeenCalled();
    expect(tracker.rateRefresh.message).toContain('no non-base rates');
    expect(savedState().snapshots).toHaveLength(1);
  });

  it('unlocks the control after a failed job and lets the user retry', async () => {
    native.refresh.mockRejectedValueOnce(new Error('Worker failed')).mockResolvedValueOnce(completed);
    await mount();
    await act(() => tracker.refreshRates());
    expect(tracker.rateRefresh.isRefreshing).toBe(false);
    expect(tracker.rateRefresh.message).toContain('Could not update rates');
    expect(native.remove).toHaveBeenCalledOnce();
    expect(native.acknowledge).not.toHaveBeenCalled();
    await act(() => tracker.refreshRates());
    expect(savedState().snapshots).toHaveLength(2);
    expect(native.remove).toHaveBeenCalledTimes(2);
  });

  it('keeps an unsaved result available for recovery until a new update supersedes it', async () => {
    native.refresh.mockResolvedValueOnce(completed).mockResolvedValueOnce({ ...completed, id: 'new-id' });
    await mount();
    vi.spyOn(jsdom.window.Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('Storage full');
    });
    await act(() => tracker.refreshRates());
    expect(native.acknowledge).not.toHaveBeenCalled();
    expect(tracker.storageWarning).toContain('Export a backup');
    expect(savedState().snapshots).toHaveLength(1);
    expect(tracker.state.snapshots).toHaveLength(2);
    await act(() => tracker.refreshRates());
    expect(tracker.storageWarning).toBe('');
    expect(native.acknowledge.mock.calls).toEqual([[{ id: completed.id }], [{ id: 'new-id' }]]);
    expect(savedState().snapshots).toHaveLength(2);
  });
});
