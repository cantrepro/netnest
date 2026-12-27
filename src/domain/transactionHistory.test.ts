import { describe, expect, it } from 'vitest';
import { createPortfolio } from '../../tests/fixtures/portfolio';
import type { Transaction } from '../types';
import { transactionCsv } from './transactionCsv';
import { defaultFilters, filterTransactions, summarizeTransactions } from './transactionHistory';

const localDate = (month: number, day: number, hour = 9) =>
  new Date(2026, month - 1, day, hour, 59, 0).toISOString();

const entries: Transaction[] = [
  { id: '1', holdingId: 'everyday', amount: 1000, rate: 0.75, date: localDate(1, 31, 23),
    status: 'posted', type: 'income', category: 'Salary' },
  { id: '2', holdingId: 'checking', amount: 6.9, rate: 1, date: localDate(2, 1, 0),
    status: 'recorded', type: 'expense', category: 'Subscriptions', description: 'News' },
  { id: '3', holdingId: 'everyday', toHoldingId: 'travel', toAmount: 50.34, fee: 0.1,
    amount: 100, rate: 0.75, date: localDate(2, 15),
    status: 'posted', type: 'transfer', category: 'Savings', note: 'Emergency fund' },
  { id: '4', holdingId: 'reserve', amount: 500, rate: 0.75, date: localDate(3, 1),
    status: 'pending', type: 'expense', category: 'Travel' },
];
const { holdings } = createPortfolio();
const filtered = (filter: Partial<typeof defaultFilters>) =>
  filterTransactions(entries, holdings, { ...defaultFilters, ...filter }, new Date(2026, 1, 28))
    .map(({ id }) => id);

describe('transaction reports', () => {
  it('separates principal from cash flow, counts fees once and skips pending entries', () => {
    expect(summarizeTransactions(entries)).toMatchObject({
      income: 750, expense: 6.975, transfer: 75, net: 743.025, pending: 1,
    });
    expect(summarizeTransactions([])).toMatchObject({
      income: 0, expense: 0, transfer: 0, net: 0, pending: 0,
    });
  });

  it('shows categories and pending projections separately from completed activity', () => {
    const actual = summarizeTransactions(entries);
    expect(actual.categories.expense.get('Transfer fees')?.toNumber()).toBe(0.075);
    expect(actual.categories.expense.get('Subscriptions')?.toNumber()).toBe(6.9);
    expect(actual.categories.expense.has('Travel')).toBe(false);
    const planned = summarizeTransactions(entries, true);
    expect(planned).toMatchObject({ income: 0, expense: 375, transfer: 0, net: -375, pending: 1 });
    expect(planned.categories.expense.get('Travel')?.toNumber()).toBe(375);
  });

  it('combines both sides of transfers, multi-term search, type, category and status', () => {
    expect(filtered({ holdingId: 'travel' })).toEqual(['3']);
    expect(filtered({ holdingId: 'everyday' })).toEqual(['3', '1']);
    expect(filtered({ query: '  EMERGENCY   EUR CAD ' })).toEqual(['3']);
    expect(filtered({ query: 'news', type: 'expense', status: 'recorded' })).toEqual(['2']);
    expect(filtered({ query: 'news', type: 'income' })).toEqual([]);
    expect(filtered({ type: 'expense', category: 'Travel' })).toEqual(['4']);
    expect(filtered({ status: 'pending' })).toEqual(['4']);
  });

  it('uses inclusive local dates at midnight, month and year boundaries', () => {
    expect(filtered({ period: 'month' })).toEqual(['3', '2']);
    expect(filtered({ period: 'lastMonth' })).toEqual(['1']);
    expect(filtered({ period: 'days30' })).toEqual(['3', '2', '1']);
    expect(filtered({ period: 'year' })).toEqual(['4', '3', '2', '1']);
    expect(filtered({ period: 'custom', start: '2026-01-31', end: '2026-01-31' })).toEqual(['1']);
    expect(filtered({ period: 'custom', start: '2026-02-15' })).toEqual(['4', '3']);
    expect(filtered({ period: 'custom', end: '2026-02-01' })).toEqual(['2', '1']);
  });

  it('compares amounts in a common base currency without mutating entries', () => {
    expect(filtered({ sort: 'oldest' })).toEqual(['1', '2', '3', '4']);
    expect(filtered({ sort: 'largest' })).toEqual(['1', '4', '3', '2']);
    expect(filtered({ sort: 'smallest' })).toEqual(['2', '3', '4', '1']);
    expect(entries.map(({ id }) => id)).toEqual(['1', '2', '3', '4']);
  });

  it('exports actual transfer legs and safely quotes text including spreadsheet formulas', () => {
    const entry = { ...entries[2], description: '  =1+1', note: 'A "quoted",\nsecond line' };
    const csv = transactionCsv([entry], new Map(holdings.map((h) => [h.id, h])), 'USD');
    expect(csv).toContain('"Everyday account","CAD",100,"Travel fund","EUR",50.34,0.1,"USD",0.75,75,0.075');
    expect(csv).toContain(`"'  =1+1"`);
    expect(csv).toContain('"A ""quoted"",\nsecond line"');
    expect(csv).not.toContain('Subscriptions');
  });
});
