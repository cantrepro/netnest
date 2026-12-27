import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react';
import { formatMoney, formatQuantity, formatSnapshotDate } from '../domain/calculations';
import { repeatIntervals } from '../domain/transactions';
import type { Holding, TrackerSettings, Transaction, TransactionType } from '../types';

export const transactionTypes: Record<TransactionType, { label: string; icon: LucideIcon }> = {
  income: { label: 'Income', icon: ArrowDownLeft },
  expense: { label: 'Expense', icon: ArrowUpRight },
  transfer: { label: 'Transfer', icon: ArrowRightLeft },
};

const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export const units = (amount: number, symbol: string, hidden: boolean) =>
  `${hidden ? '••••' : formatQuantity(amount)} ${symbol}`;

export const TransactionMark = ({ type }: { type: TransactionType }) => {
  const Icon = transactionTypes[type].icon;
  return <span className={`transaction-mark mark-${type}`} aria-hidden="true"><Icon /></span>;
};

interface TransactionRowProps {
  entry: Transaction;
  holdings: Map<string, Holding>;
  settings: TrackerSettings;
  onEdit: (entry: Transaction) => void;
}

export const TransactionRow = ({ entry, holdings, settings, onEdit }: TransactionRowProps) => {
  const { type, status, amount, rate, category, description } = entry;
  const { baseCurrency, compactNumbers: compact, privacyMode: hidden } = settings;
  const from = holdings.get(entry.holdingId)!;
  const to = entry.toHoldingId ? holdings.get(entry.toHoldingId) : undefined;
  const title = description || category;
  const label = transactionTypes[type].label;
  const account = to ? `${from.name} → ${to.name}` : from.name;
  const symbols = to && from.symbol !== to.symbol ? `${from.symbol} → ${to.symbol}` : from.symbol;
  const sign = hidden || to ? '' : type === 'income' ? '+' : '−';
  const showNative = !!to || from.symbol !== baseCurrency || Math.abs(rate - 1) > 1e-12;
  const fee = entry.fee ? `Fee ${units(entry.fee, from.symbol, hidden)}` : '';

  return (
    <button className="data-row transaction-grid" type="button" onClick={() => onEdit(entry)}>
      <span className="position-name">
        <TransactionMark type={type} />
        <span className="row-label">
          <strong>{title}</strong>
          {title !== label && <small className="wide-only">
            {label}{description && category !== label ? ` · ${category}` : ''}
          </small>}
          <small className="narrow-only">{account}</small>
          <small className="narrow-only">{formatSnapshotDate(entry.date)}{title !== label && ` · ${label}`}</small>
          {status !== 'posted' && (
            <span className={`transaction-status is-${status}`}>
              {status === 'pending' ? 'Pending' : 'Record only'}
              {entry.repeat && ` · ${repeatIntervals[entry.repeat.interval]}`}
            </span>
          )}
        </span>
      </span>
      <span className="wide-only transaction-account">
        {account}
        <small>{symbols}</small>
      </span>
      <span className="wide-only transaction-date">
        {formatSnapshotDate(entry.date)}
        <small>{time.format(new Date(entry.date))}</small>
      </span>
      <span className="row-value">
        <strong className={!hidden && status !== 'pending' ? `amount-${type}` : undefined}>
          {sign}{formatMoney(amount * rate, baseCurrency, { compact, hidden, maximumFractionDigits: 2 })}
        </strong>
        {showNative && <small>
          {units(amount, from.symbol, hidden)}
          {to && from.symbol !== to.symbol && <> → {units(entry.toAmount!, to.symbol, hidden)}</>}
        </small>}
        {fee && <small>{fee}</small>}
      </span>
      <ChevronRight className="row-chevron" />
    </button>
  );
};
