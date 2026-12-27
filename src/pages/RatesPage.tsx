import { IonContent, IonPage, IonToast } from '@ionic/react';
import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { AppHeader, BaseCurrencySelect, RefreshRatesButton } from '../components/AppHeader';
import { AssetMark } from '../components/AssetMark';
import { RateFormModal } from '../components/RateFormModal';
import { canChooseInitialCurrency } from '../data/initialState';
import { formatMoney, formatSnapshotDate } from '../domain/calculations';
import { useTracker } from '../state/TrackerContext';
import type { AssetRate, RateDraft } from '../types';

export const RatesPage = () => {
  const { state, addRate, updateRate, removeRate, rateRefresh } = useTracker();
  const { rates, holdings, settings } = state;
  const [target, setTarget] = useState<AssetRate | 'new' | null>(null);
  const [toast, setToast] = useState('');
  const editing = target === 'new' ? null : target;
  const isInUse = editing ? holdings.some(({ symbol }) => symbol === editing.symbol) : false;
  const isBase = editing?.symbol === settings.baseCurrency;

  const save = (draft: RateDraft) => {
    if (editing) {
      updateRate(editing.symbol, draft);
      setToast(`${editing.symbol} updated`);
      return true;
    }
    const added = addRate(draft);
    if (added) setToast(`${draft.symbol} added`);
    return added;
  };

  return (
    <IonPage>
      <IonContent className="app-content">
        <main className="page-shell rates-shell">
          <AppHeader title="Rates">
            <RefreshRatesButton />
            <button
              type="button"
              className="button button-primary"
              disabled={rateRefresh.isRefreshing}
              onClick={() => setTarget('new')}
            >
              <Plus /> Add symbol
            </button>
          </AppHeader>
          <div className="rates-grid">
            <div className="page-column">
              <section className="surface base-currency-card">
                <h2>Base currency</h2>
                <p>{canChooseInitialCurrency(state)
                  ? 'Choose the currency for your totals. You can add other currencies and investments with Add symbol.'
                  : 'Add a currency with Add symbol, then select it here to convert portfolio values, transaction totals, and snapshots.'}</p>
                <BaseCurrencySelect fullName />
              </section>
              <RateGroup
                title="Currencies"
                rates={rates.filter(({ kind }) => kind === 'currency')}
                onEdit={setTarget}
              />
            </div>
            <RateGroup
              title="Investments"
              rates={rates.filter(({ kind }) => kind === 'security')}
              onEdit={setTarget}
            />
          </div>
        </main>
      </IonContent>
      <RateFormModal
        isOpen={!!target}
        asset={editing}
        baseCurrency={settings.baseCurrency}
        canDelete={!isInUse && !isBase}
        deleteReason={isBase ? 'Your base currency cannot be deleted.' : isInUse ? 'Remove or change its holdings first.' : undefined}
        onDismiss={() => setTarget(null)}
        onSave={save}
        onDelete={(symbol) => {
          if (removeRate(symbol)) setToast(`${symbol} deleted`);
        }}
      />
      <IonToast isOpen={!!toast} message={toast} duration={1800} position="top" onDidDismiss={() => setToast('')} />
    </IonPage>
  );
};

interface RateGroupProps {
  title: string;
  rates: AssetRate[];
  onEdit: (asset: AssetRate) => void;
}

const RateGroup = ({ title, rates, onEdit }: RateGroupProps) => {
  const { state, rateRefresh } = useTracker();
  const { baseCurrency } = state.settings;

  return (
    <section className="surface rate-group">
      <div className="section-heading">
        <h2>{title}<span className="count-badge">{rates.length}</span></h2>
        <small>Per unit in {baseCurrency}</small>
      </div>
      <div className="row-list">
        {rates.map((asset) => {
          const isBase = asset.symbol === baseCurrency;
          const hasDate = Number.isFinite(Date.parse(asset.updatedAt));
          return (
            <button
              type="button"
              className="data-row rate-row"
              key={asset.symbol}
              disabled={rateRefresh.isRefreshing}
              onClick={() => onEdit(asset)}
            >
              <AssetMark asset={asset} />
              <span className="row-label">
                <strong>{asset.symbol}</strong>
                <small>{asset.name}</small>
              </span>
              <span className="row-value">
                <strong>
                  {formatMoney(asset.rate, baseCurrency, { maximumFractionDigits: asset.rate < 1 ? 8 : 4 })}
                </strong>
                {isBase ? <small className="base-label">Base currency</small> :
                  hasDate && <small>Updated {formatSnapshotDate(asset.updatedAt)}</small>}
              </span>
              <ChevronRight className="row-chevron" />
            </button>
          );
        })}
        {!rates.length && <p className="no-investments">Add an investment symbol to track its price here.</p>}
      </div>
    </section>
  );
};
