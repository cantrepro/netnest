import { CalendarDays, ChevronDown, ChevronRight, X } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { formatCount, formatMoney } from '../domain/calculations';
import { periods, summarizeTransactions, type TransactionFilters } from '../domain/transactionHistory';
import type { TrackerSettings, Transaction, TransactionType } from '../types';
import { TransactionMark } from './TransactionRow';

export const flowTypes = [
  { type: 'income', label: 'Income' },
  { type: 'expense', label: 'Expenses' },
  { type: 'transfer', label: 'Transfers' },
] as const;

interface CashFlowSummaryProps {
  entries: Transaction[];
  filters: TransactionFilters;
  settings: TrackerSettings;
  onFilter: (filters: Partial<TransactionFilters>) => void;
}

export const CashFlowSummary = ({ entries, filters, settings, onFilter }: CashFlowSummaryProps) => {
  const [detail, setDetail] = useState<TransactionType | null>(null);
  const planned = filters.status === 'pending';
  const totals = useMemo(() => summarizeTransactions(entries, planned), [entries, planned]);
  const { baseCurrency, privacyMode: hidden, compactNumbers: compact } = settings;
  const money = (amount: number) => formatMoney(amount, baseCurrency, { hidden, compact, maximumFractionDigits: 2 });
  const net = money(totals.net);
  const longValues = flowTypes.some(({ type }) => money(totals[type]).length > 10);
  const selected = !hidden && detail && totals[detail] ? detail : null;

  return (
    <>
      <div className="cash-flow">
        <section className="checkpoint">
          <div className="cash-flow-heading">
            <h2>{planned ? 'Pending cash flow' : 'Net cash flow'}</h2>
            <label className="select-field">
              <CalendarDays /><span>{periods[filters.period]}</span><ChevronDown />
              <select aria-label="Transaction date range" value={filters.period}
                onChange={(event) => onFilter({ period: event.target.value as TransactionFilters['period'] })}>
                {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <strong aria-live="polite" style={{ '--characters': net.length } as CSSProperties}>{net}</strong>
          <div className="hero-meta">
            {planned ? (
              <button type="button" onClick={() => onFilter({ status: 'all' })}>Back to all statuses <ChevronRight /></button>
            ) : totals.pending ? (
              <button type="button" onClick={() => onFilter({ status: 'pending' })}>
                {formatCount(totals.pending, 'pending transaction')} excluded <ChevronRight />
              </button>
            ) : 'Income minus expenses'}
          </div>
        </section>

        <section className={`surface flow-totals${longValues ? ' long-values' : ''}`}
          aria-label={`Transaction totals in ${baseCurrency}`}>
          {flowTypes.map(({ type, label }) => {
            const showDetails = !hidden && totals[type] > 0;
            const value = money(totals[type]);
            return (
              <button type="button" key={type} disabled={!showDetails}
                aria-expanded={showDetails ? selected === type : undefined}
                aria-label={showDetails ? `${label} by category, ${value}` : undefined}
                onClick={() => setDetail(selected === type ? null : type)}>
                <TransactionMark type={type} />
                <span>{label}{showDetails && <ChevronDown />}</span>
                <strong style={{ '--characters': value.length } as CSSProperties}>{value}</strong>
              </button>
            );
          })}
        </section>
      </div>

      {selected && (
        <section className={`surface category-breakdown breakdown-${selected}`}>
          <div className="section-heading">
            <h2>{flowTypes.find(({ type }) => selected === type)?.label} by category</h2>
            <button type="button" className="icon-button" aria-label="Close category breakdown"
              onClick={() => setDetail(null)}><X /></button>
          </div>
          {[...totals.categories[selected]].sort((a, b) => b[1].comparedTo(a[1])).map(([label, value]) => {
            const percentage = value.toNumber() / totals[selected] * 100;
            return (
              <div key={label} className="breakdown-line">
                <span>{label}</span>
                <div className="mix-track" aria-hidden="true"><span style={{ width: `${percentage}%` }} /></div>
                <small>{percentage < 0.1 ? '<0.1' : percentage.toFixed(1)}%</small>
                <strong>{money(value.toNumber())}</strong>
              </div>
            );
          })}
        </section>
      )}
    </>
  );
};
