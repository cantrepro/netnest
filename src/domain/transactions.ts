import { Decimal } from 'decimal.js';
import type { AssetRate, Holding, RepeatInterval, TrackerState, Transaction, TransactionDraft, TransactionRepeat } from '../types';

// Cover the full exponent range of finite JS numbers when adding or subtracting.
// Rounding before the final number conversion could silently drop a small fee.
const Balance = Decimal.clone({ precision: 640 });

export const involvesHolding = (entry: TransactionDraft, id: string) =>
  entry.holdingId === id || entry.toHoldingId === id;

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

export const convertedAmount = (amount: number, from: AssetRate, to: AssetRate): number => {
  if (!positive(amount)) return 0;
  if (from.symbol === to.symbol) return amount;
  return new Decimal(amount).times(from.rate).dividedBy(to.rate)
    .toDecimalPlaces(to.kind === 'security' ? 8 : 2).toNumber();
};

export const repeatIntervals: Record<RepeatInterval, string> = {
  weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', yearly: 'Yearly',
};

export const nextTransactionDate = (date: string, repeat: TransactionRepeat): string => {
  const next = new Date(date);
  if (repeat.interval === 'weekly' || repeat.interval === 'biweekly') {
    next.setDate(next.getDate() + (repeat.interval === 'weekly' ? 7 : 14));
  } else {
    const months = repeat.interval === 'monthly' ? 1 : 12;
    next.setMonth(next.getMonth() + months + 1, 0);
    next.setDate(Math.min(repeat.day, next.getDate()));
  }
  return next.toISOString();
};

const validateEntry = (entry: TransactionDraft, holdings: Map<string, Holding>): string | undefined => {
  if (!['income', 'expense', 'transfer'].includes(entry.type)) return 'Choose a transaction type.';
  if (!['posted', 'pending', 'recorded'].includes(entry.status)) return 'Choose a transaction status.';
  if (typeof entry.date !== 'string' || entry.date.length !== 24 || !Number.isFinite(Date.parse(entry.date)) ||
      new Date(entry.date).toISOString() !== entry.date) return 'Choose a valid date and time.';
  if (typeof entry.category !== 'string' || !entry.category.trim() || entry.category.length > 48) {
    return 'Enter a category of up to 48 characters.';
  }
  if (entry.description !== undefined && (typeof entry.description !== 'string' || entry.description.length > 100)) {
    return 'Keep the description within 100 characters.';
  }
  if (entry.note !== undefined && (typeof entry.note !== 'string' || entry.note.length > 300)) {
    return 'Keep the note within 300 characters.';
  }
  if (entry.repeat !== undefined && (!entry.repeat || entry.status === 'recorded' ||
      typeof entry.repeat.interval !== 'string' || !Object.hasOwn(repeatIntervals, entry.repeat.interval) ||
      !Number.isInteger(entry.repeat.day) || entry.repeat.day < 1 || entry.repeat.day > 31)) {
    return 'Choose a valid repeat schedule.';
  }
  const from = holdings.get(entry.holdingId);
  if (!from) return 'Choose a holding.';
  if (!positive(entry.amount)) return 'Enter an amount greater than zero.';
  if (entry.type !== 'transfer') {
    if (entry.toHoldingId !== undefined || entry.toAmount !== undefined || entry.fee !== undefined) {
      return 'Only transfers can have a destination and a fee.';
    }
    return;
  }
  const to = entry.toHoldingId && holdings.get(entry.toHoldingId);
  if (!to) return 'Choose a destination holding.';
  if (from.id === to.id) return 'Choose two different holdings.';
  if (!positive(entry.toAmount)) return 'Enter a received amount greater than zero.';
  if (from.symbol === to.symbol && entry.amount !== entry.toAmount) {
    return 'Amounts must match when both holdings use the same symbol.';
  }
  if (entry.fee !== undefined && (!Number.isFinite(entry.fee) || entry.fee < 0)) {
    return 'Enter a fee of zero or more.';
  }
};

const validValuation = (entry: TransactionDraft, rate: number) =>
  positive(rate) && positive(entry.amount * rate) &&
  Number.isFinite((entry.amount + (entry.fee ?? 0)) * rate);

export const validTransactions = (value: unknown, holdings: Holding[]): value is Transaction[] => {
  if (!Array.isArray(value)) return false;
  const byId = new Map(holdings.map((holding) => [holding.id, holding]));
  const ids = new Set<string>();
  return value.every((entry) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || ids.has(entry.id) ||
        validateEntry(entry, byId) || !validValuation(entry, entry.rate) ||
        (entry.repeat && entry.status !== 'pending')) return false;
    ids.add(entry.id);
    return true;
  });
};

interface TransactionPlan {
  balances: Map<string, number>;
  rate: number;
  error?: never;
}

// Net the old and new legs before checking balances. For example, reducing a
// transfer must only remove the difference from a destination that has spent it.
export const planTransaction = (
  state: TrackerState,
  draft: TransactionDraft | null,
  editingId?: string,
): TransactionPlan | { error: string; balances?: never; rate?: never } => {
  const original = editingId ? state.transactions.find(({ id }) => id === editingId) : undefined;
  if (editingId && !original) return { error: 'This transaction no longer exists.' };
  const holdings = new Map(state.holdings.map((holding) => [holding.id, holding]));
  const rates = new Map(state.rates.map((asset) => [asset.symbol, asset.rate]));
  let rate = 1;
  if (draft) {
    const error = validateEntry(draft, holdings);
    if (error) return { error };
    const symbol = holdings.get(draft.holdingId)!.symbol;
    const keepRate = original && original.status !== 'pending' &&
      holdings.get(original.holdingId)?.symbol === symbol;
    rate = keepRate ? original.rate : rates.get(symbol)!;
    if (!validValuation(draft, rate)) return { error: 'Choose an amount within the supported range.' };
  }

  const deltas = new Map<string, Decimal>();
  const change = (id: string, value: Decimal) => {
    deltas.set(id, (deltas.get(id) ?? new Balance(0)).plus(value));
  };
  const apply = (entry: TransactionDraft, direction: 1 | -1) => {
    if (entry.status !== 'posted') return;
    const amount = new Balance(entry.amount).plus(entry.fee ?? 0);
    change(entry.holdingId, amount.times(entry.type === 'income' ? direction : -direction));
    if (entry.type === 'transfer') {
      change(entry.toHoldingId!, new Balance(entry.toAmount!).times(direction));
    }
  };
  if (original) apply(original, -1);
  if (draft) apply(draft, 1);

  const balances = new Map<string, number>();
  for (const [id, delta] of deltas) {
    const holding = holdings.get(id)!;
    const debt = holding.category === 'Liabilities';
    const balance = new Balance(holding.balance).plus(debt ? delta.negated() : delta);
    if (balance.isNegative() && !balance.isZero()) {
      return { error: debt
        ? `This would pay more than the amount owed on ${holding.name}.`
        : `Insufficient balance in ${holding.name} (${holding.symbol}).` };
    }
    const next = balance.toNumber();
    if (!Number.isFinite(next * rates.get(holding.symbol)!) || !balance.equals(next)) {
      return { error: 'Use a smaller amount or fewer decimal places for this balance.' };
    }
    balances.set(id, next);
  }
  return { balances, rate };
};

export type TransactionAction =
  | { type: 'ADD_TRANSACTION' | 'UPDATE_TRANSACTION'; payload: TransactionDraft & { id: string }; updatedAt: string; nextId?: string }
  | { type: 'REMOVE_TRANSACTION'; payload: string; updatedAt: string };

export const applyTransaction = (state: TrackerState, action: TransactionAction): TrackerState => {
  const entry = action.type === 'REMOVE_TRANSACTION' ? null : action.payload;
  const id = action.type === 'REMOVE_TRANSACTION' ? action.payload : action.payload.id;
  const adding = action.type === 'ADD_TRANSACTION';
  if (!id.trim() || (adding && state.transactions.some((item) => item.id === id))) return state;
  const plan = planTransaction(state, entry, adding ? undefined : id);
  if (plan.error !== undefined) return state;

  const saved = entry && { ...entry, rate: plan.rate };
  const transactions = !saved ? state.transactions.filter((item) => item.id !== id)
    : adding ? [saved, ...state.transactions]
    : state.transactions.map((item) => item.id === id ? saved : item);
  // Only posting advances a schedule. Future occurrences always require review.
  if (action.type !== 'REMOVE_TRANSACTION' && saved?.status === 'posted' && saved.repeat) {
    const nextId = action.nextId;
    if (!nextId?.trim() || transactions.some((item) => item.id === nextId)) return state;
    transactions.unshift({
      ...saved, id: nextId, status: 'pending', date: nextTransactionDate(saved.date, saved.repeat),
    });
    delete saved.repeat;
  }
  const holdings = state.holdings.map((holding) => {
    const balance = plan.balances.get(holding.id);
    return balance === undefined || balance === holding.balance
      ? holding : { ...holding, balance, updatedAt: action.updatedAt };
  });
  return { ...state, holdings, transactions };
};
