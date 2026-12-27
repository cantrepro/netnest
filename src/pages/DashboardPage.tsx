import { IonContent, IonPage, IonToast } from '@ionic/react';
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  ChartSpline,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Wallet,
} from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { AllocationDonut } from '../components/AllocationDonut';
import { AppHeader, BaseCurrencySelect, RefreshRatesButton } from '../components/AppHeader';
import { AssetMark, CategoryMark } from '../components/AssetMark';
import { HoldingEditor, type HoldingTarget } from '../components/HoldingEditor';
import { Sparkline } from '../components/Sparkline';
import { TransactionEditor, type TransactionTarget } from '../components/TransactionEditor';
import { TransactionFab } from '../components/TransactionFab';
import { TransactionRow } from '../components/TransactionRow';
import { canChooseInitialCurrency } from '../data/initialState';
import {
  formatChangePercent,
  formatCount,
  formatMoney,
  formatQuantity,
  formatSnapshotDate,
  getCategoryAllocation,
  getChange,
  getHoldingValue,
  getNetWorth,
  getSnapshotValue,
  getSymbolAllocation,
  isIncludedInNetWorth,
  type AllocationSlice,
} from '../domain/calculations';
import { useTracker } from '../state/TrackerContext';
import type { AppView } from '../types';

interface DashboardPageProps {
  onNavigate: (view: AppView) => void;
  onViewTransactions: (id: string) => void;
}

const groupSmallAssets = (slices: AllocationSlice[]): AllocationSlice[] => {
  if (slices.length <= 5) return slices;
  const others = slices.slice(4);
  return [...slices.slice(0, 4), {
    key: 'other-assets',
    label: 'Other assets',
    color: '#9ea9b5',
    percentage: others.reduce((sum, item) => sum + item.percentage, 0),
    value: others.reduce((sum, item) => sum + item.value, 0),
  }];
};

export const DashboardPage = ({ onNavigate, onViewTransactions }: DashboardPageProps) => {
  const { state, addSnapshot, setPrivacyMode } = useTracker();
  const { rates, holdings, settings, snapshots, transactions } = state;
  const { privacyMode: hidden, compactNumbers: compact, baseCurrency, includeIlliquid } = settings;
  const [target, setTarget] = useState<HoldingTarget>(null);
  const [transactionTarget, setTransactionTarget] = useState<TransactionTarget | null>(null);
  const [toast, setToast] = useState('');
  const [groupBy, setGroupBy] = useState('category');
  const [showAllAssets, setShowAllAssets] = useState(false);

  const { total, categories, assets, positions } = useMemo(() => ({
    total: getNetWorth(holdings, rates, includeIlliquid),
    categories: getCategoryAllocation(holdings, rates, includeIlliquid),
    assets: getSymbolAllocation(holdings, rates, includeIlliquid),
    positions: holdings
      .filter((holding) => isIncludedInNetWorth(holding, includeIlliquid))
      .sort((a, b) => getHoldingValue(b, rates) - getHoldingValue(a, rates)),
  }), [holdings, rates, includeIlliquid]);
  const history = useMemo(() => snapshots
    .map((snapshot) => ({ date: snapshot.date, value: getSnapshotValue(snapshot, includeIlliquid) }))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date)),
  [snapshots, includeIlliquid]);
  const latest = history.at(-1);
  const comparison = latest && Math.abs(latest.value - total) < 0.005 ? history.at(-2) : latest;
  const change = getChange(total, comparison?.value);
  const moneyOptions = { hidden, compact, maximumFractionDigits: 2 };
  const balance = formatMoney(total, baseCurrency, moneyOptions);
  const showChange = change.hasComparison && comparison && !hidden;
  const byId = useMemo(() => new Map(holdings.map((holding) => [holding.id, holding])), [holdings]);
  const recent = useMemo(() => transactions.filter((item) => item.status !== 'pending')
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3), [transactions]);

  return (
    <IonPage>
      <IonContent className="app-content" fixedSlotPlacement="before">
        {holdings.length > 0 && <TransactionFab onClick={() => setTransactionTarget({})} />}
        <main className="page-shell dashboard-shell">
          <AppHeader title="Overview">
            <RefreshRatesButton />
            {holdings.length > 0 && <button type="button" className="button save-snapshot" onClick={() => {
              addSnapshot('Manual snapshot');
              setToast('Snapshot saved');
            }}>
              <Camera /> Save snapshot
            </button>}
            {holdings.length > 0 && <button type="button" className="button button-primary" onClick={() => setTarget('new')}>
              <Plus /> Add holding
            </button>}
          </AppHeader>

          <section className="worth-hero" aria-labelledby="net-worth-title">
            <div className="hero-topline">
              <h2 id="net-worth-title">Total net worth</h2>
              <button
                type="button"
                className="hero-visibility"
                aria-label={hidden ? 'Show balances' : 'Hide balances'}
                onClick={() => setPrivacyMode(!hidden)}
              >
                {hidden ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <div className="hero-balance" style={{ '--characters': balance.length } as CSSProperties}>
              {balance}
            </div>
            <div className="hero-meta">
              {showChange ? (
                <>
                  <strong className={change.amount < 0 ? 'is-loss' : undefined}>
                    {formatChangePercent(change.percentage)}
                  </strong>
                  <span>since {formatSnapshotDate(comparison.date)}</span>
                </>
              ) : (
                <>
                  <span>{formatCount(positions.length, 'holding')}</span>
                  <span className="separator-dot" />
                  <span>{formatCount(assets.length, 'asset')}</span>
                </>
              )}
            </div>
            {(holdings.length > 0 || history.length > 0) && (
              <button
                type="button"
                className="hero-chart-button"
                title="Open detailed net worth chart"
                onClick={() => onNavigate('net-worth-chart')}
              >
                {showChange
                  ? <Sparkline values={history.map(({ value }) => value).concat(total)} />
                  : <ChartSpline />}
                View trend <ArrowUpRight />
              </button>
            )}
          </section>

          {positions.length > 0 ? (
            <>
              <div className="overview-panels">
                <section className="surface allocation-card" aria-labelledby="allocation-title">
                  <div className="section-heading">
                    <h2 id="allocation-title">Asset allocation</h2>
                    <label className="select-field">
                      {groupBy === 'category' ? 'By category' : 'By asset'}
                      <ChevronDown />
                      <select aria-label="Group allocation" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                        <option value="category">By category</option>
                        <option value="symbol">By asset</option>
                      </select>
                    </label>
                  </div>
                  <AllocationDonut
                    slices={groupBy === 'category' ? categories : groupSmallAssets(assets)}
                    count={positions.length}
                    currency={baseCurrency}
                    hidden={hidden}
                    compact={compact}
                  />
                </section>

                <section className="surface top-holdings" aria-labelledby="holdings-title">
                  <div className="section-heading">
                    <h2 id="holdings-title">Top holdings</h2>
                    <button type="button" className="text-button" onClick={() => onNavigate('holdings')}>
                      View all <ArrowRight />
                    </button>
                  </div>
                  <div className="row-list">
                    {positions.slice(0, 4).map((holding) => (
                      <button type="button" className="data-row top-holding" key={holding.id} onClick={() => setTarget(holding)}>
                        <CategoryMark category={holding.category} />
                        <span className="row-label">
                          <strong>{holding.name}</strong>
                          <small>{hidden ? '••••' : formatQuantity(holding.balance)} {holding.symbol}</small>
                        </span>
                        <strong className="row-value">
                          {formatMoney(getHoldingValue(holding, rates), baseCurrency, moneyOptions)}
                        </strong>
                        <ChevronRight className="row-chevron" />
                      </button>
                    ))}
                  </div>
                </section>
              </div>

              <section className="surface largest-assets" aria-labelledby="assets-title">
                <div className="section-heading">
                  <h2 id="assets-title">Largest assets</h2>
                  {assets.length > 5 && (
                    <button
                      type="button"
                      className="text-button"
                      aria-expanded={showAllAssets}
                      onClick={() => setShowAllAssets(!showAllAssets)}
                    >
                      {showAllAssets ? 'Show less' : 'Show all'} <ChevronDown />
                    </button>
                  )}
                </div>
                <div className="asset-mix">
                  {(showAllAssets ? assets : assets.slice(0, 5)).map((slice) => {
                    const rate = rates.find(({ symbol }) => symbol === slice.key)!;
                    return (
                      <div className="mix-item" key={slice.key}>
                        <AssetMark asset={rate} />
                        <div className="mix-body">
                          <div className="mix-numbers">
                            <strong>{slice.label}</strong>
                            <span>{hidden ? '•••' : `${slice.percentage.toFixed(1)}%`}</span>
                          </div>
                          <div className="mix-track">
                            {!hidden && <span style={{ width: `${slice.percentage}%`, backgroundColor: slice.color }} />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : holdings.length ? (
            <section className="surface empty-state">
              <Wallet />
              <h2>All holdings are excluded</h2>
              <p>Include illiquid assets in Settings to see them here.</p>
              <button className="button button-primary" type="button" onClick={() => onNavigate('settings')}>
                Open settings
              </button>
            </section>
          ) : (
            <section className="surface empty-state portfolio-start">
              <Wallet />
              <h2>Start your portfolio</h2>
              {canChooseInitialCurrency(state) ? (
                <>
                  <p>Choose your base currency, then add an account with its current balance.</p>
                  <BaseCurrencySelect fullName />
                </>
              ) : (
                <p>Add an account or investment to see its value in {baseCurrency}. You can add more symbols in Rates.</p>
              )}
              <button className="button button-primary" type="button" onClick={() => setTarget('new')}>
                <Plus /> Add your first holding
              </button>
              <button type="button" className="text-button" onClick={() => onNavigate('settings')}>
                Restore a backup in Settings <ArrowRight />
              </button>
            </section>
          )}
          {recent.length > 0 && (
            <section className="surface transaction-history recent-transactions" aria-labelledby="recent-title">
              <div className="section-heading">
                <h2 id="recent-title">Recent transactions</h2>
                <button type="button" className="text-button" onClick={() => onNavigate('transactions')}>
                  View all <ArrowRight />
                </button>
              </div>
              <div className="row-list">
                {recent.map((entry) => (
                  <TransactionRow key={entry.id} entry={entry} holdings={byId} settings={settings}
                    onEdit={(entry) => setTransactionTarget({ entry })} />
                ))}
              </div>
            </section>
          )}
        </main>
      </IonContent>
      {transactionTarget && <TransactionEditor target={transactionTarget}
        onDismiss={() => setTransactionTarget(null)} onMessage={(message) => setToast(message)} />}
      <HoldingEditor target={target} onDismiss={() => setTarget(null)} onMessage={setToast} onViewTransactions={onViewTransactions} />
      <IonToast isOpen={!transactionTarget && !target && !!toast} message={toast} duration={1800} position="top" onDidDismiss={() => setToast('')} />
    </IonPage>
  );
};
