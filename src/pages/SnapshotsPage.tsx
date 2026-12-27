import { IonContent, IonPage, IonToast } from '@ionic/react';
import { Camera, ChevronDown, ChevronRight, History, House, Wallet } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { AppHeader } from '../components/AppHeader';
import { SnapshotFormModal } from '../components/SnapshotFormModal';
import { Sparkline } from '../components/Sparkline';
import {
  formatChangePercent,
  formatMoney,
  formatSnapshotDate,
  getChange,
  getNetWorthBreakdown,
  getSnapshotValue,
} from '../domain/calculations';
import { useTracker } from '../state/TrackerContext';
import type { Snapshot } from '../types';

const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export const SnapshotsPage = () => {
  const { state, addSnapshot, updateSnapshot, removeSnapshot } = useTracker();
  const { snapshots, holdings, rates, settings } = state;
  const { privacyMode: hidden, compactNumbers: compact, baseCurrency, includeIlliquid } = settings;
  const [editing, setEditing] = useState<Snapshot | null>(null);
  const [newestFirst, setNewestFirst] = useState(true);
  const [toast, setToast] = useState('');
  const sorted = useMemo(
    () => [...snapshots].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    [snapshots],
  );
  const latest = sorted[0];
  const breakdown = latest ?? getNetWorthBreakdown(holdings, rates);
  const latestValue = getSnapshotValue(breakdown, includeIlliquid);
  const change = getChange(latestValue, sorted[1] && getSnapshotValue(sorted[1], includeIlliquid));
  const money = (amount: number) => formatMoney(amount, baseCurrency, { hidden, compact, maximumFractionDigits: 2 });

  const saveCurrentSnapshot = () => {
    addSnapshot('Manual snapshot');
    setToast('Current values saved');
  };

  return (
    <IonPage>
      <IonContent className="app-content">
        <main className="page-shell snapshots-shell">
          <AppHeader title="Snapshots">
            <button
              type="button"
              className="button button-primary"
              title="Save current snapshot"
              onClick={saveCurrentSnapshot}
            >
              <Camera /> Save snapshot
            </button>
          </AppHeader>

          <div className="snapshot-summary">
            <section className="checkpoint">
              <h2>{latest ? 'Latest checkpoint' : 'Current net worth'}</h2>
              <strong style={{ '--characters': money(latestValue).length } as CSSProperties}>{money(latestValue)}</strong>
              <div className="hero-meta">
                {change.hasComparison && !hidden && (
                  <strong className={change.amount < 0 ? 'is-loss' : undefined}>
                    {formatChangePercent(change.percentage)}
                  </strong>
                )}
                {latest ? formatSnapshotDate(latest.date) : 'Ready for your first snapshot'}
              </div>
              {!hidden && sorted.length > 1 && (
                <Sparkline values={sorted.map((item) => getSnapshotValue(item, includeIlliquid)).reverse()} />
              )}
            </section>
            <section className="surface snapshot-breakdown" aria-label="Value breakdown">
              <div>
                <span className="setting-icon"><Wallet /></span>
                <span>Excluding illiquid</span>
                <strong>{money(breakdown.amount)}</strong>
              </div>
              <div>
                <span className="setting-icon"><House /></span>
                <span>Illiquid amount<small>{includeIlliquid ? 'Included in' : 'Excluded from'} net worth</small></span>
                <strong>{money(breakdown.illiquid_amount)}</strong>
              </div>
            </section>
          </div>

          <section className="surface history-panel">
            <div className="section-heading">
              <h2>History<span className="count-badge">{snapshots.length}</span></h2>
              {snapshots.length > 1 && (
                <label className="select-field">
                  {newestFirst ? 'Newest first' : 'Oldest first'}
                  <ChevronDown />
                  <select
                    aria-label="Sort snapshots"
                    value={newestFirst ? 'newest' : 'oldest'}
                    onChange={(event) => setNewestFirst(event.target.value === 'newest')}
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                </label>
              )}
            </div>
            {sorted.length ? (
              <div className="row-list">
                <div className="list-heading snapshot-grid" aria-hidden="true">
                  <span>Snapshot</span>
                  <span>Excluding illiquid</span>
                  <span>Illiquid amount</span>
                  <span>Net worth ({baseCurrency})</span>
                </div>
                {(newestFirst ? sorted : [...sorted].reverse()).map((snapshot) => (
                  <button
                    type="button"
                    className="data-row snapshot-entry snapshot-grid"
                    key={snapshot.id}
                    onClick={() => setEditing(snapshot)}
                  >
                    <span className="position-name">
                      <span className="setting-icon"><Camera /></span>
                      <span className="row-label">
                        <strong>{snapshot.label || 'Net worth snapshot'}</strong>
                        <small>{formatSnapshotDate(snapshot.date)} · {timeFormat.format(new Date(snapshot.date))}</small>
                      </span>
                    </span>
                    <span className="wide-only">{money(snapshot.amount)}</span>
                    <span className="wide-only">{money(snapshot.illiquid_amount)}</span>
                    <span className="row-value">
                      <strong>{money(getSnapshotValue(snapshot, includeIlliquid))}</strong>
                      <small className="narrow-only">{includeIlliquid ? 'With illiquid' : 'Liquid total'}</small>
                    </span>
                    <ChevronRight className="row-chevron" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <History />
                <h2>No snapshots yet</h2>
                <p>Save your current balances to start tracking changes over time.</p>
                <button type="button" className="button" onClick={saveCurrentSnapshot}>Save current values</button>
              </div>
            )}
          </section>
        </main>
      </IonContent>

      <SnapshotFormModal
        isOpen={!!editing}
        snapshot={editing}
        baseCurrency={baseCurrency}
        includeIlliquid={includeIlliquid}
        hidden={hidden}
        onDismiss={() => setEditing(null)}
        onSave={(draft) => {
          if (!editing) return;
          updateSnapshot(editing.id, draft);
          setToast('Snapshot updated');
        }}
        onDelete={(id) => {
          removeSnapshot(id);
          setToast('Snapshot deleted');
        }}
      />
      <IonToast isOpen={!!toast} message={toast} duration={1800} position="top" onDidDismiss={() => setToast('')} />
    </IonPage>
  );
};
