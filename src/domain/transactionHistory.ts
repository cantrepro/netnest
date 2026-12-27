import { Decimal } from 'decimal.js';
import type { Holding, Transaction, TransactionDraft, TransactionStatus, TransactionType } from '../types';
import { toLocalDateTime } from './dates';
import { involvesHolding } from './transactions';

export const periods = {
  all: 'All time',
  month: 'This month',
  lastMonth: 'Last month',
  days30: 'Last 30 days',
  year: 'This year',
  custom: 'Custom dates',
};

export const sortOptions = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  largest: 'Largest amount',
  smallest: 'Smallest amount',
};

export interface TransactionFilters {
  query: string;
  type: 'all' | TransactionType;
  holdingId: string;
  status: 'all' | TransactionStatus;
  category: string;
  period: keyof typeof periods;
  start: string;
  end: string;
  sort: keyof typeof sortOptions;
}

export const defaultFilters: TransactionFilters = {
  query: '', type: 'all', holdingId: '', status: 'all', category: '',
  period: 'all', start: '', end: '', sort: 'newest',
};

export const dateRange = ({ period, start, end }: TransactionFilters, now: Date) => {
  const year = now.getFullYear();
  const month = now.getMonth();
  const local = (monthIndex: number, day: number) =>
    toLocalDateTime(new Date(year, monthIndex, day).toISOString()).slice(0, 10);
  switch (period) {
    case 'month': return [local(month, 1), local(month + 1, 0)];
    case 'lastMonth': return [local(month - 1, 1), local(month, 0)];
    case 'days30': return [local(month, now.getDate() - 29), local(month, now.getDate())];
    case 'year': return [local(0, 1), local(12, 0)];
    case 'custom': return [start, end];
    default: return ['', ''];
  }
};

export const transactionMatcher = (holdings: Holding[], filters: TransactionFilters, now = new Date()) => {
  const [start, end] = dateRange(filters, now);
  const terms = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const names = new Map(holdings.map((holding) => [holding.id, `${holding.name} ${holding.symbol}`]));
  return (entry: TransactionDraft) => {
    if (filters.type !== 'all' && filters.type !== entry.type) return false;
    if (filters.status !== 'all' && filters.status !== entry.status) return false;
    if (filters.holdingId && !involvesHolding(entry, filters.holdingId)) return false;
    if (filters.category && filters.category !== entry.category) return false;
    if (start || end) {
      const day = toLocalDateTime(entry.date).slice(0, 10);
      if ((start && day < start) || (end && day > end)) return false;
    }
    if (!terms.length) return true;
    const text = [
      entry.type, entry.description, entry.category, entry.note, names.get(entry.holdingId),
      entry.toHoldingId && names.get(entry.toHoldingId),
    ].join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  };
};

export const filterTransactions = (
  entries: Transaction[],
  holdings: Holding[],
  filters: TransactionFilters,
  now = new Date(),
) => entries.filter(transactionMatcher(holdings, filters, now)).sort((a, b) => {
  if (filters.sort === 'oldest') return a.date.localeCompare(b.date);
  if (filters.sort === 'largest' || filters.sort === 'smallest') {
    const diff = b.amount * b.rate - a.amount * a.rate;
    if (diff) return filters.sort === 'largest' ? diff : -diff;
  }
  return b.date.localeCompare(a.date);
});

export const summarizeTransactions = (entries: Transaction[], planned = false) => {
  const totals = { income: new Decimal(0), expense: new Decimal(0), transfer: new Decimal(0) };
  const categories: Record<TransactionType, Map<string, Decimal>> = {
    income: new Map(), expense: new Map(), transfer: new Map(),
  };
  const add = (type: TransactionType, category: string, amount: number, rate: number) => {
    const value = new Decimal(amount).times(rate);
    totals[type] = totals[type].plus(value);
    categories[type].set(category, value.plus(categories[type].get(category) ?? 0));
  };
  let pending = 0;
  for (const entry of entries) {
    const isPending = entry.status === 'pending';
    if (isPending) pending++;
    if (isPending !== planned) continue;
    add(entry.type, entry.category, entry.amount, entry.rate);
    if (entry.fee) add('expense', 'Transfer fees', entry.fee, entry.rate);
  }
  return {
    income: totals.income.toNumber(),
    expense: totals.expense.toNumber(),
    transfer: totals.transfer.toNumber(),
    net: totals.income.minus(totals.expense).toNumber(),
    pending,
    categories,
  };
};
