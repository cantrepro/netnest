import { IonContent, IonPage, IonToast } from '@ionic/react';
import {
  ArrowDownToLine, ArrowDownWideNarrow, ArrowRightLeft, ChevronDown, ChevronRight,
  Plus, ReceiptText, Search, SlidersHorizontal, Wallet, X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { CashFlowSummary, flowTypes } from '../components/CashFlowSummary';
import { TransactionEditor, type TransactionTarget } from '../components/TransactionEditor';
import { TransactionFab } from '../components/TransactionFab';
import { TransactionMark, TransactionRow } from '../components/TransactionRow';
import { formatCount } from '../domain/calculations';
import { transactionCsv } from '../domain/transactionCsv';
import {
  defaultFilters, filterTransactions, sortOptions, transactionMatcher, type TransactionFilters,
} from '../domain/transactionHistory';
import { exportFile } from '../services/exportFile';
import { useTracker } from '../state/TrackerContext';
import type { TransactionDraft, TransactionType } from '../types';

const quickActions = [
  { type: 'income', label: 'Income', hint: 'Salary, dividends or refunds' },
  { type: 'expense', label: 'Expense', hint: 'Purchases, bills or fees' },
  { type: 'transfer', label: 'Transfer', hint: 'Move between holdings' },
] as const;

const types = [{ type: 'all', label: 'All' }, ...flowTypes] as const;

const pageSize = 50;

interface TransactionsPageProps {
  initialHoldingId: string;
  onManageHoldings: () => void;
}

export const TransactionsPage = ({ initialHoldingId, onManageHoldings }: TransactionsPageProps) => {
  const { state } = useTracker();
  const { transactions, holdings, settings } = state;
  const { baseCurrency, privacyMode: hidden } = settings;
  const [target, setTarget] = useState<TransactionTarget | null>(null);
  const [toast, setToast] = useState('');
  const [outsideFilters, setOutsideFilters] = useState(false);
  const [filters, setFilters] = useState<TransactionFilters>({ ...defaultFilters, holdingId: initialHoldingId });
  const [showFilters, setShowFilters] = useState(!!initialHoldingId);
  const [limit, setLimit] = useState(pageSize);

  const byId = useMemo(() => new Map(holdings.map((holding) => [holding.id, holding])), [holdings]);
  const categories = useMemo(() => {
    const choices = new Set(transactions.map(({ category }) => category));
    if (filters.category) choices.add(filters.category);
    return [...choices].sort();
  }, [transactions, filters.category]);
  const matches = useMemo(() => filterTransactions(transactions, holdings, filters), [transactions, holdings, filters]);
  const advancedCount = [filters.holdingId, filters.category, filters.status !== 'all'].filter(Boolean).length;
  const filtered = !!(filters.query || advancedCount || filters.period !== 'all' || filters.type !== 'all');
  const invalidRange = filters.period === 'custom' && filters.start && filters.end && filters.start > filters.end;
  const setFilter = (update: Partial<TransactionFilters>) => {
    setFilters((current) => ({ ...current, ...update }));
    setOutsideFilters(false);
    setLimit(pageSize);
  };
  const clearFilters = () => {
    setFilter(defaultFilters);
    setShowFilters(false);
  };
  const add = (type: TransactionType) => {
    setTarget({
      type, holdingId: filters.holdingId || undefined,
      status: filters.status === 'all' ? 'posted' : filters.status,
    });
  };
  const addTransaction = () => add(filters.type === 'all' ? 'expense' : filters.type);

  const notifyChange = (message: string, draft?: TransactionDraft) => {
    const outside = !!draft && filtered && !transactionMatcher(holdings, filters)(draft);
    if (!draft && transactions.length === 1) clearFilters();
    setOutsideFilters(outside);
    setToast(outside ? `${message}. Hidden by current filters.` : message);
  };

  const download = async () => {
    if (hidden || !matches.length) return;
    try {
      const name = `netnest-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      await exportFile(transactionCsv(matches, byId, baseCurrency), name, 'text/csv;charset=utf-8', 'NetNest transactions');
      setToast(`Exported ${formatCount(matches.length, 'transaction')}`);
    } catch {
      setToast('Could not export transactions');
    }
  };

  return (
    <IonPage>
      <IonContent className="app-content" fixedSlotPlacement="before">
        {holdings.length > 0 && <TransactionFab label="Quick add transaction" onClick={addTransaction} />}
        <div className="page-shell transactions-shell">
          <AppHeader title="Transactions">
            {holdings.length > 1 && (
              <button type="button" className="button transfer-shortcut" aria-label="Transfer between holdings"
                onClick={() => add('transfer')}>
                <ArrowRightLeft /> <span>Transfer</span>
              </button>
            )}
            {holdings.length > 0 && (
              <button type="button" className="button button-primary" aria-label="Add transaction"
                onClick={addTransaction}>
                <Plus /> <span>Add<span className="transaction-action-suffix"> transaction</span></span>
              </button>
            )}
          </AppHeader>

          <CashFlowSummary entries={matches} filters={filters} settings={settings} onFilter={setFilter} />

          {filters.period === 'custom' && (
            <div className="surface custom-range">
              <label className="form-field">From date
                <input type="date" value={filters.start} max={filters.end}
                  onChange={(event) => setFilter({ start: event.target.value })} />
              </label>
              <label className="form-field">To date
                <input type="date" value={filters.end} min={filters.start}
                  onChange={(event) => setFilter({ end: event.target.value })} />
              </label>
              <button type="button" className="text-button" onClick={() => setFilter({ period: 'all', start: '', end: '' })}>
                Clear dates
              </button>
              {invalidRange && <p role="alert" className="form-error">Choose an end date on or after the start date.</p>}
            </div>
          )}

          {!holdings.length ? (
            <section className="surface empty-state">
              <Wallet />
              <h2>Add a holding first</h2>
              <p>Transactions need an account, cash balance or investment to track.</p>
              <button type="button" className="button button-primary" onClick={onManageHoldings}>Open Holdings</button>
            </section>
          ) : !transactions.length ? (
            <section className="surface transaction-welcome">
              <span className="receipt-art" aria-hidden="true"><ReceiptText /></span>
              <h2>No transactions yet</h2>
              <p>Record your first transaction to track money moving in, out and between your holdings.</p>
              {filters.holdingId && (
                <button type="button" className="filter-chip" aria-pressed="true" onClick={clearFilters}>
                  {byId.get(filters.holdingId)?.name} · {byId.get(filters.holdingId)?.symbol} <X />
                </button>
              )}
              <div className="quick-transactions">
                {quickActions.map(({ type, label, hint }) => (
                  <button type="button" key={type} onClick={() => type === 'transfer' && holdings.length < 2
                    ? onManageHoldings() : add(type)}>
                    <TransactionMark type={type} />
                    <span className="row-label">
                      <strong>{type === 'transfer' && holdings.length < 2 ? 'Add holding' : label}</strong>
                      <small>{type === 'transfer' && holdings.length < 2 ? 'Add a second holding first' : hint}</small>
                    </span>
                    <ChevronRight className="row-chevron" />
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <section className="surface transaction-history">
              <div className="transaction-tools">
                <div className="section-heading">
                  <h2>Activity<span className="count-badge" aria-live="polite">{matches.length}</span></h2>
                  {filtered && <button type="button" className="text-button" onClick={clearFilters}>Clear filters</button>}
                </div>
                <div className="list-actions">
                  <div className="search-field">
                    <Search />
                    <input type="search" placeholder="Search activity" aria-label="Search transactions"
                      value={filters.query} onChange={(event) => setFilter({ query: event.target.value })} />
                    {filters.query && (
                      <button type="button" aria-label="Clear search" onClick={() => setFilter({ query: '' })}><X /></button>
                    )}
                  </div>
                  <button type="button" className="button show-filters" onClick={() => setShowFilters(!showFilters)}
                    aria-expanded={showFilters} aria-controls="transaction-filters">
                    <SlidersHorizontal /> Filters{advancedCount > 0 && ` (${advancedCount})`}
                  </button>
                  <label className="select-field sort-field">
                    <ArrowDownWideNarrow /><span>{sortOptions[filters.sort]}</span><ChevronDown />
                    <select aria-label="Sort transactions" value={filters.sort}
                      onChange={(event) => setFilter({ sort: event.target.value as TransactionFilters['sort'] })}>
                      {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                </div>
              </div>
              <div id="transaction-filters" className="transaction-filters" hidden={!showFilters}>
                <label className="form-field">Holding
                  <span className="form-select">
                    <select aria-label="Filter by holding" value={filters.holdingId}
                      onChange={(event) => setFilter({ holdingId: event.target.value })}>
                      <option value="">All holdings</option>
                      {holdings.map(({ id, name, symbol }) => <option key={id} value={id}>{name} · {symbol}</option>)}
                    </select>
                    <ChevronDown />
                  </span>
                </label>
                <label className="form-field">Category
                  <span className="form-select">
                    <select aria-label="Filter by category" value={filters.category}
                      onChange={(event) => setFilter({ category: event.target.value })}>
                      <option value="">All categories</option>
                      {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                    <ChevronDown />
                  </span>
                </label>
                <label className="form-field">Status
                  <span className="form-select">
                    <select aria-label="Filter by status" value={filters.status}
                      onChange={(event) => setFilter({ status: event.target.value as TransactionFilters['status'] })}>
                      <option value="all">All statuses</option>
                      <option value="posted">Posted</option>
                      <option value="pending">Pending</option>
                      <option value="recorded">Record only</option>
                    </select>
                    <ChevronDown />
                  </span>
                </label>
              </div>
              <div className="filter-scroll" role="group" aria-label="Filter by transaction type">
                {types.map(({ type, label }) => (
                  <button type="button" key={type} className="filter-chip" aria-pressed={filters.type === type}
                    onClick={() => setFilter({ type })}>{label}</button>
                ))}
                {matches.length > 0 && !hidden && (
                  <button type="button" className="text-button export-transactions" onClick={download} aria-label="Export results as CSV">
                    <ArrowDownToLine /> <span>Export CSV</span>
                  </button>
                )}
              </div>
              {matches.length ? (
                <div className="row-list">
                  <div className="list-heading transaction-grid" aria-hidden="true">
                    <span>Transaction</span><span>Holding</span><span>Date</span><span>Amount ({baseCurrency})</span>
                  </div>
                  {matches.slice(0, limit).map((entry) => (
                    <TransactionRow key={entry.id} entry={entry} holdings={byId} settings={settings}
                      onEdit={(entry) => setTarget({ entry })} />
                  ))}
                  {matches.length > limit && (
                    <button className="text-button more-transactions" type="button" onClick={() => setLimit(limit + pageSize)}>
                      Show {Math.min(pageSize, matches.length - limit)} more <ChevronDown />
                    </button>
                  )}
                </div>
              ) : (
                <div className="empty-state">
                  <Search />
                  <h2>No matching transactions</h2>
                  <p>Try a different search or change the filters.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </IonContent>
      {target && <TransactionEditor target={target} onDismiss={() => setTarget(null)} onMessage={notifyChange} />}
      <IonToast
        isOpen={!target && !!toast}
        message={toast}
        duration={outsideFilters ? 4500 : 2200}
        position="top"
        buttons={outsideFilters ? [{ text: 'Show all', handler: clearFilters }] : []}
        onDidDismiss={() => { setToast(''); setOutsideFilters(false); }}
      />
    </IonPage>
  );
};
