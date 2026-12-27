import { IonContent, IonPage, IonToast } from '@ionic/react';
import { ArrowDownWideNarrow, ChevronDown, ChevronRight, Plus, Search, Wallet, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { CategoryMark } from '../components/AssetMark';
import { HoldingEditor, type HoldingTarget } from '../components/HoldingEditor';
import { TransactionEditor } from '../components/TransactionEditor';
import { TransactionFab } from '../components/TransactionFab';
import {
  formatCount,
  formatMoney,
  formatQuantity,
  getHoldingValue,
  isIncludedInNetWorth,
} from '../domain/calculations';
import { useTracker } from '../state/TrackerContext';
import type { HoldingCategory } from '../types';

type CategoryFilter = 'All' | HoldingCategory;

const sortOptions = {
  highest: 'Highest value',
  lowest: 'Lowest value',
  name: 'Name A–Z',
  updated: 'Last edited',
};

type Sort = keyof typeof sortOptions;

export const HoldingsPage = ({ onViewTransactions }: { onViewTransactions: (id: string) => void }) => {
  const { state } = useTracker();
  const { holdings, rates, settings } = state;
  const { privacyMode: hidden, compactNumbers: compact, baseCurrency, includeIlliquid } = settings;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [sort, setSort] = useState<Sort>('highest');
  const [target, setTarget] = useState<HoldingTarget>(null);
  const [addingTransaction, setAddingTransaction] = useState(false);
  const [toast, setToast] = useState('');

  const categories = useMemo<CategoryFilter[]>(
    () => ['All', ...new Set(holdings.map((holding) => holding.category))],
    [holdings],
  );
  const filter = categories.includes(category) ? category : 'All';
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return holdings
      .filter((holding) => filter === 'All' || holding.category === filter)
      .map((holding) => ({
        holding,
        rate: rates.find((asset) => asset.symbol === holding.symbol)!,
        value: getHoldingValue(holding, rates),
      }))
      .filter(({ holding, rate }) =>
        !needle || [holding.name, holding.symbol, rate.name].some((text) => text.toLowerCase().includes(needle)),
      )
      .sort((a, b) => {
        switch (sort) {
          case 'name': return a.holding.name.localeCompare(b.holding.name);
          case 'updated': return Date.parse(b.holding.updatedAt) - Date.parse(a.holding.updatedAt);
          case 'lowest': return a.value - b.value;
          default: return b.value - a.value;
        }
      });
  }, [holdings, rates, filter, query, sort]);

  const included = filtered.filter(({ holding }) => filter !== 'All' || isIncludedInNetWorth(holding, includeIlliquid));
  const excludedCount = filtered.length - included.length;
  const filteredTotal = included.reduce((sum, { value }) => sum + value, 0);
  const moneyOptions = { hidden, compact, maximumFractionDigits: 2 };

  return (
    <IonPage>
      <IonContent className="app-content" fixedSlotPlacement="before">
        {holdings.length > 0 && <TransactionFab onClick={() => setAddingTransaction(true)} />}
        <main className="page-shell holdings-shell">
          <AppHeader title="Holdings">
            <button type="button" className="button button-primary" onClick={() => setTarget('new')}>
              <Plus /> Add holding
            </button>
          </AppHeader>
          <section className="surface holdings-panel" aria-label="Portfolio holdings">
            <div className="holdings-tools">
              <div className="portfolio-summary" aria-live="polite">
                <div className="portfolio-caption">
                  <h2>{filter === 'All' ? (query.trim() ? 'Search results' : 'All holdings') : filter}</h2>
                  <span className="separator-dot" />
                  {formatCount(filtered.length, 'position')}
                </div>
                <strong>{formatMoney(filteredTotal, baseCurrency, moneyOptions)}</strong>
                {excludedCount > 0 && <small>{excludedCount} illiquid excluded from total</small>}
                {filter === 'Illiquid' && !includeIlliquid && <small>Excluded from net worth</small>}
              </div>
              <div className="list-actions">
                <div className="search-field">
                  <Search />
                  <input
                    type="search"
                    aria-label="Search accounts or symbols"
                    placeholder="Search holdings"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X /></button>}
                </div>
                <label className="select-field sort-field">
                  <ArrowDownWideNarrow />
                  <span>{sortOptions[sort]}</span>
                  <ChevronDown />
                  <select
                    aria-label="Sort holdings"
                    value={sort}
                    onChange={(event) => setSort(event.target.value as Sort)}
                  >
                    {Object.entries(sortOptions).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="filter-scroll" role="group" aria-label="Filter by category">
              {categories.map((item) => (
                <button
                  type="button"
                  key={item}
                  className="filter-chip"
                  aria-pressed={filter === item}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>

            {filtered.length ? (
              <div className="row-list">
                <div className="list-heading position-grid" aria-hidden="true">
                  <span>Holding</span>
                  <span>Category</span>
                  <span>Balance</span>
                  <span>Rate</span>
                  <span>Value ({baseCurrency})</span>
                </div>
                {filtered.map(({ holding, rate, value }) => (
                  <button
                    type="button"
                    className="data-row position-grid"
                    key={holding.id}
                    onClick={() => setTarget(holding)}
                  >
                    <span className="position-name">
                      <CategoryMark category={holding.category} />
                      <span className="row-label">
                        <strong>{holding.name}</strong>
                        <small>
                          <span className="wide-only">{rate.name}</span>
                          <span className="narrow-only">{holding.category}</span>
                          {!isIncludedInNetWorth(holding, includeIlliquid) && ' · Excluded'}
                        </small>
                      </span>
                    </span>
                    <span className="wide-only position-category">{holding.category}</span>
                    <span className="wide-only">{hidden ? '••••' : formatQuantity(holding.balance)} {holding.symbol}</span>
                    <span className="wide-only position-rate">
                      {formatMoney(rate.rate, baseCurrency, { hidden, maximumFractionDigits: rate.rate < 1 ? 6 : 4 })}
                    </span>
                    <span className="row-value">
                      <strong className={value < 0 && !hidden ? 'negative' : undefined}>
                        {formatMoney(value, baseCurrency, moneyOptions)}
                      </strong>
                      <small className="narrow-only">{hidden ? '••••' : formatQuantity(holding.balance)} {holding.symbol}</small>
                    </span>
                    <ChevronRight className="row-chevron" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <Wallet />
                <h2>{holdings.length ? 'No matching holdings' : 'No holdings yet'}</h2>
                {holdings.length ? (
                  <button type="button" className="button" onClick={() => { setQuery(''); setCategory('All'); }}>
                    Clear filters
                  </button>
                ) : <p>Add a holding to start tracking your portfolio.</p>}
              </div>
            )}
          </section>
        </main>
      </IonContent>
      {addingTransaction && <TransactionEditor
        target={{ holdingId: filtered.length === 1 ? filtered[0].holding.id : undefined }}
        onDismiss={() => setAddingTransaction(false)} onMessage={(message) => setToast(message)} />}
      <HoldingEditor target={target} onDismiss={() => setTarget(null)} onMessage={setToast} onViewTransactions={onViewTransactions} />
      <IonToast isOpen={!addingTransaction && !target && !!toast} message={toast} duration={1800} position="top" onDidDismiss={() => setToast('')} />
    </IonPage>
  );
};
