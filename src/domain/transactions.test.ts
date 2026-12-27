import { describe, expect, it } from 'vitest';
import { createPortfolio } from '../../tests/fixtures/portfolio';
import { parseBackup, trackerReducer } from '../state/TrackerContext';
import type { TrackerState, TransactionDraft } from '../types';
import { getNetWorth } from './calculations';
import { convertedAmount, nextTransactionDate, planTransaction } from './transactions';

const date = '2026-12-12T14:00:00.000Z';
const transfer = {
  id: 'one', date, type: 'transfer', category: 'Transfer', status: 'posted',
  holdingId: 'everyday', toHoldingId: 'reserve', amount: 100, toAmount: 100,
} as const;
const income = {
  id: 'one', date, type: 'income', category: 'Pay', status: 'posted',
  holdingId: 'everyday', amount: 100,
} as const;
const add = (state: TrackerState, payload: TransactionDraft & { id: string }) =>
  trackerReducer(state, { type: 'ADD_TRANSACTION', payload, updatedAt: date });
const edit = (state: TrackerState, payload: TransactionDraft & { id: string }) =>
  trackerReducer(state, { type: 'UPDATE_TRANSACTION', payload, updatedAt: date });
const remove = (state: TrackerState, id = 'one') =>
  trackerReducer(state, { type: 'REMOVE_TRANSACTION', payload: id, updatedAt: date });
const balances = (state: TrackerState) => state.holdings.map((holding) => holding.balance);
const total = (state: TrackerState) => getNetWorth(state.holdings, state.rates);

describe('holding transactions', () => {
  it('transfers atomically between same-symbol accounts and preserves checkpoints and net worth', () => {
    const portfolio = createPortfolio();
    const next = add(portfolio, transfer);
    expect(balances(next).slice(0, 2)).toEqual([1100.5, 8100]);
    expect(next.transactions).toEqual([{ ...transfer, rate: 0.75 }]);
    expect(next.holdings[0].updatedAt).toBe(date);
    expect(next.holdings[1].updatedAt).toBe(date);
    expect(total(next)).toBeCloseTo(total(portfolio), 8);
    expect(next.snapshots).toBe(portfolio.snapshots);
    expect(portfolio.transactions).toHaveLength(0);
    expect(add(next, transfer)).toBe(next);
    expect(balances(remove(next))).toEqual(balances(portfolio));
    expect(remove(next).transactions).toHaveLength(0);
  });

  it('uses actual received units and fees across symbols and reverses them after rates change', () => {
    const portfolio = createPortfolio();
    const next = add(portfolio, { ...transfer, toHoldingId: 'checking', toAmount: 74.93, fee: 1.25 });
    expect(balances(next)[0]).toBe(1099.25);
    expect(balances(next)[5]).toBe(2474.93);
    expect(total(next)).toBeCloseTo(total(portfolio) - 101.25 * 0.75 + 74.93, 8);
    const revalued = trackerReducer(next, {
      type: 'UPDATE_RATE', payload: { ...portfolio.rates[1], rate: 0.62 },
    });
    const edited = edit(revalued, { ...next.transactions[0], description: 'Moving money' });
    expect(edited.transactions[0].rate).toBe(0.75);
    expect(balances(edited)).toEqual(balances(next));
    const eur = trackerReducer(edited, { type: 'CHANGE_BASE', payload: 'EUR' });
    expect(eur.transactions[0].rate).toBeCloseTo(0.75 / 1.1, 10);
    expect(eur.transactions[0]).toMatchObject({ amount: 100, toAmount: 74.93, fee: 1.25 });
    expect(balances(remove(eur))).toEqual(balances(portfolio));
  });

  it('supports fractional shares, full withdrawals and small decimal amounts without drift', () => {
    const portfolio = createPortfolio();
    portfolio.holdings[0].balance = 0.3;
    const first = add(portfolio, { ...income, type: 'expense', amount: 0.1 });
    expect(balances(first)[0]).toBe(0.2);
    const second = add(first, {
      ...transfer, id: 'two', amount: 0.2, toHoldingId: 'index', toAmount: 0.00016833,
    });
    expect(balances(second)[0]).toBe(0);
    expect(balances(second)[2]).toBe(40.50016833);
    expect(balances(remove(remove(second, 'two')))).toEqual(balances(portfolio));
    expect(convertedAmount(100, portfolio.rates[1], portfolio.rates[0])).toBe(75);
    expect(convertedAmount(1, portfolio.rates[0], portfolio.rates[3])).toBeCloseTo(1 / 250, 8);
  });

  it('edits both endpoints and changes transaction types without applying any amount twice', () => {
    const portfolio = createPortfolio();
    const moved = edit(add(portfolio, transfer), {
      ...transfer, holdingId: 'reserve', toHoldingId: 'cash', amount: 10, toAmount: 10,
    });
    expect(balances(moved).slice(0, 5)).toEqual([1200.5, 7990, 40.5, 30, 110]);
    const changed = edit(moved, income);
    expect(balances(changed)).toEqual(balances(add(portfolio, income)));
    const spent = edit(changed, { ...income, type: 'expense' });
    expect(total(spent)).toBeCloseTo(total(portfolio) - 75, 8);
    expect(balances(remove(spent))).toEqual(balances(portfolio));
    expect(edit(portfolio, transfer)).toBe(portfolio);
    expect(remove(portfolio)).toBe(portfolio);
  });

  it('refuses changes that would lose money when serialized to a backup', () => {
    const portfolio = createPortfolio();
    expect(add(portfolio, { ...transfer, fee: 1e-22 })).toBe(portfolio);
    expect(add(portfolio, { ...income, amount: 1e50 })).toBe(portfolio);
    const state = add(portfolio, transfer);
    state.rates[2].rate = 1e-315;
    expect(trackerReducer(state, { type: 'CHANGE_BASE', payload: 'EUR' })).toBe(state);
    expect(parseBackup(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('nets edits before checking funds and blocks reversals of money already spent', () => {
    const portfolio = createPortfolio();
    portfolio.holdings[1].balance = 0;
    const spent = add(add(portfolio, transfer), {
      ...income, id: 'two', holdingId: 'reserve', amount: 80, type: 'expense',
    });
    expect(remove(spent)).toBe(spent);
    expect(edit(spent, { ...transfer, amount: 79, toAmount: 79 })).toBe(spent);
    expect(balances(edit(spent, { ...transfer, amount: 80, toAmount: 80 }))[1]).toBe(0);
    expect(planTransaction(spent, null, 'one').error).toContain('Insufficient');
  });

  it('handles payments, charges and borrowing on positive amounts owed', () => {
    const portfolio = createPortfolio();
    portfolio.holdings[1].category = 'Liabilities';
    portfolio.holdings[1].balance = 150;
    const payment = add(portfolio, transfer);
    expect(balances(payment).slice(0, 2)).toEqual([1100.5, 50]);
    expect(total(payment)).toBeCloseTo(total(portfolio), 8);
    expect(add(payment, { ...transfer, id: 'two' })).toBe(payment);
    const borrowing = edit(payment, { ...transfer, holdingId: 'reserve', toHoldingId: 'everyday' });
    expect(balances(borrowing).slice(0, 2)).toEqual([1300.5, 250]);
    const charge = edit(payment, { ...income, type: 'expense', holdingId: 'reserve' });
    expect(balances(charge)[1]).toBe(250);
    expect(balances(remove(charge))).toEqual(balances(portfolio));
  });

  it('keeps transactions on excluded holdings and leaves the inclusion choice to net worth', () => {
    const portfolio = createPortfolio();
    portfolio.holdings[1].category = 'Illiquid';
    const next = add(portfolio, transfer);
    expect(total(next)).toBeCloseTo(total(portfolio) - 75, 8);
    expect(getNetWorth(next.holdings, next.rates, true)).toBeCloseTo(
      getNetWorth(portfolio.holdings, portfolio.rates, true), 8,
    );
  });

  it('saves pending and already-accounted-for entries without changing balances', () => {
    const portfolio = createPortfolio();
    const pending = add(portfolio, { ...transfer, status: 'pending' });
    expect(balances(pending)).toEqual(balances(portfolio));
    expect(pending.transactions).toHaveLength(1);
    const posted = edit(pending, transfer);
    expect(balances(posted)).toEqual(balances(add(portfolio, transfer)));
    const recorded = edit(posted, { ...transfer, status: 'recorded' });
    expect(balances(recorded)).toEqual(balances(portfolio));
    expect(balances(remove(recorded))).toEqual(balances(portfolio));
  });

  it('advances a repeating transfer one pending entry at a time, even through short months', () => {
    const portfolio = createPortfolio();
    const january = new Date(2024, 0, 31, 10, 30).toISOString();
    const repeat = { interval: 'monthly', day: 31 } as const;
    const first = trackerReducer(portfolio, {
      type: 'ADD_TRANSACTION', payload: { ...transfer, date: january, repeat },
      nextId: 'two', updatedAt: date,
    });
    expect(balances(first)).toEqual(balances(add(portfolio, transfer)));
    expect(first.transactions).toHaveLength(2);
    expect(first.transactions[1].repeat).toBeUndefined();
    expect(first.transactions[0]).toMatchObject({
      id: 'two', status: 'pending', repeat, date: new Date(2024, 1, 29, 10, 30).toISOString(),
    });
    const backup = parseBackup(JSON.parse(JSON.stringify(first)))!;
    expect(backup).toEqual(first);
    const same = edit(backup, { ...backup.transactions[0], note: 'Scheduled' });
    expect(same.transactions).toHaveLength(2);
    expect(balances(same)).toEqual(balances(first));
    const second = trackerReducer(same, {
      type: 'UPDATE_TRANSACTION', payload: { ...same.transactions[0], status: 'posted' },
      nextId: 'three', updatedAt: date,
    });
    expect(second.transactions[0]).toMatchObject({
      id: 'three', status: 'pending', repeat, date: new Date(2024, 2, 31, 10, 30).toISOString(),
    });
    expect(balances(second).slice(0, 2)).toEqual([1000.5, 8200]);
    const stopped = remove(second, 'three');
    expect(stopped.transactions).toHaveLength(2);
    expect(balances(stopped)).toEqual(balances(second));
  });

  it('preserves local wall-clock time for weekly and yearly schedules', () => {
    const leapDay = new Date(2024, 1, 29, 9, 0).toISOString();
    expect(nextTransactionDate(leapDay, { interval: 'yearly', day: 29 }))
      .toBe(new Date(2025, 1, 28, 9, 0).toISOString());
    expect(nextTransactionDate(leapDay, { interval: 'weekly', day: 29 }))
      .toBe(new Date(2024, 2, 7, 9, 0).toISOString());
    expect(nextTransactionDate(leapDay, { interval: 'biweekly', day: 29 }))
      .toBe(new Date(2024, 2, 14, 9, 0).toISOString());
  });

  it('rejects invalid, incomplete or unaffordable transfers without partial changes', () => {
    const portfolio = createPortfolio();
    for (const fields of [
      { amount: 0 }, { amount: -1 }, { amount: Infinity }, { amount: NaN }, { toAmount: 0 },
      { fee: -1 }, { fee: NaN }, { fee: 2000 }, { toAmount: 99 }, { toHoldingId: transfer.holdingId },
      { holdingId: 'missing' }, { toHoldingId: 'missing' }, { date: 'invalid' }, { category: ' ' },
      { amount: 2000, toAmount: 2000 }, { id: '' },
    ]) {
      expect(add(portfolio, { ...transfer, ...fields })).toBe(portfolio);
    }
  });

  it('protects both linked holdings, allows renaming, and unlocks them when unlinked', () => {
    const portfolio = createPortfolio();
    const next = add(portfolio, transfer);
    for (const holding of next.holdings.slice(0, 2)) {
      expect(trackerReducer(next, { type: 'REMOVE_HOLDING', payload: holding.id })).toBe(next);
      expect(trackerReducer(next, { type: 'UPDATE_HOLDING', payload: { ...holding, symbol: 'EUR' } })).toBe(next);
      expect(trackerReducer(next, {
        type: 'UPDATE_HOLDING', payload: { ...holding, category: 'Liabilities' },
      })).toBe(next);
      expect(trackerReducer(next, { type: 'UPDATE_HOLDING', payload: { ...holding, name: 'Renamed' } }))
        .not.toBe(next);
      expect(trackerReducer(remove(next), { type: 'REMOVE_HOLDING', payload: holding.id }).holdings)
        .toHaveLength(portfolio.holdings.length - 1);
    }
  });

  it('round-trips a full withdrawal without replaying it and rejects broken backup links', () => {
    const portfolio = createPortfolio();
    const next = add(portfolio, { ...transfer, amount: 1200.5, toAmount: 1200.5 });
    const restored = parseBackup(JSON.parse(JSON.stringify({ app: 'NetNest', state: next })));
    expect(restored).toEqual(next);
    expect(balances(remove(restored!))).toEqual(balances(portfolio));
    const entry = next.transactions[0];
    for (const transactions of [
      null, undefined, {}, [null], [entry, entry], [{ ...entry, rate: 0 }], [{ ...entry, amount: -1 }],
      [{ ...entry, toHoldingId: 'unknown' }], [{ ...entry, type: 'expense' }],
      [{ ...entry, date: '2026-02-30T10:00:00.000Z' }], [{ ...entry, status: 'bad' }],
      [{ ...entry, status: 'pending', repeat: { interval: 'invalid', day: 12 } }],
    ]) {
      expect(parseBackup({ ...next, transactions })).toBeNull();
    }
    expect(parseBackup({ ...next, holdings: [...next.holdings, next.holdings[0]] })).toBeNull();
  });
});
