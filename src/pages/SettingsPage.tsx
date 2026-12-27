import { IonAlert, IonContent, IonPage, IonToast } from '@ionic/react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronRight,
  EyeOff,
  House,
  Monitor,
  Moon,
  Trash2,
  ShieldCheck,
  Shrink,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { AppHeader } from '../components/AppHeader';
import { formatCount } from '../domain/calculations';
import { exportFile } from '../services/exportFile';
import { parseBackup, useTracker } from '../state/TrackerContext';
import type { ThemeMode, TrackerState } from '../types';

const themeChoices: { value: ThemeMode; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

interface PreferenceProps {
  label: string;
  description: string;
  icon: LucideIcon;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}

const Preference = ({ label, description, icon: Icon, enabled, onChange }: PreferenceProps) => (
  <button
    type="button"
    role="switch"
    aria-checked={enabled}
    aria-label={label}
    className="data-row preference"
    onClick={() => onChange(!enabled)}
  >
    <span className="setting-icon"><Icon /></span>
    <span className="row-label"><strong>{label}</strong><small>{description}</small></span>
    <span className="switch-track" aria-hidden="true" />
  </button>
);

export const SettingsPage = () => {
  const {
    state,
    setPrivacyMode,
    setCompactNumbers,
    setIncludeIlliquid,
    setTheme,
    restoreBackup,
    rateRefresh,
    resetState,
  } = useTracker();
  const fileInput = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState('');
  const [showReset, setShowReset] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<TrackerState | null>(null);

  const exportData = async () => {
    const payload = {
      app: 'NetNest',
      exportedAt: new Date().toISOString(),
      state,
    };
    const data = JSON.stringify(payload, null, 2);
    const filename = `netnest-backup-${new Date().toISOString().slice(0, 10)}.json`;

    try {
      await exportFile(data, filename, 'application/json', 'NetNest backup');
      setToast('Backup ready');
    } catch {
      setToast('Could not create the backup');
    }
  };

  const importData = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setToast('');
    try {
      const backup = parseBackup(JSON.parse(await file.text()));
      if (backup) setPendingBackup(backup);
      else setToast('That file is not a valid NetNest backup');
    } catch {
      setToast('Could not read that backup');
    }
  };

  return (
    <IonPage>
      <IonContent className="app-content">
        <main className="page-shell settings-shell">
          <AppHeader title="Settings" />
          <div className="settings-grid">
            <div className="page-column">
              <section className="surface appearance">
                <h2>Appearance</h2>
                <div className="theme-picker" role="group" aria-label="Theme">
                  {themeChoices.map(({ value, icon: Icon, label }) => (
                    <button
                      type="button"
                      key={value}
                      className={`theme-choice theme-choice--${value}`}
                      aria-pressed={state.settings.theme === value}
                      onClick={() => setTheme(value)}
                    >
                      <span className="theme-preview" aria-hidden="true">
                        <span /><span /><span />
                        {state.settings.theme === value && <Check />}
                      </span>
                      <span className="theme-name"><Icon /> {label}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="surface settings-section">
                <h2>Balance preferences</h2>
                <div className="row-list">
                  <Preference
                    label="Privacy mode"
                    description="Hide amounts and percentages across NetNest."
                    icon={EyeOff}
                    enabled={state.settings.privacyMode}
                    onChange={setPrivacyMode}
                  />
                  <Preference
                    label="Include illiquid assets in net worth"
                    description="Count property and other hard-to-sell assets in totals."
                    icon={House}
                    enabled={state.settings.includeIlliquid}
                    onChange={setIncludeIlliquid}
                  />
                  <Preference
                    label="Compact large values"
                    description="Abbreviate large balances, for example, $12.5K."
                    icon={Shrink}
                    enabled={state.settings.compactNumbers}
                    onChange={setCompactNumbers}
                  />
                </div>
              </section>
            </div>

            <section className="surface settings-section backups">
              <h2>Data and backups</h2>
              <div className="backup-info">
                <ShieldCheck />
                <div>
                  <strong>Stored on this device</strong>
                  <p>Export a backup before switching devices. Backups contain your unencrypted balances and history, even in privacy mode.</p>
                </div>
              </div>
              <div className="row-list">
                <button type="button" className="data-row" onClick={exportData}>
                  <span className="setting-icon"><ArrowDownToLine /></span>
                  <span className="row-label">
                    <strong>Export backup</strong>
                    <small>Save holdings, transactions, rates, snapshots, and settings as JSON.</small>
                  </span>
                  <ChevronRight className="row-chevron" />
                </button>
                <button
                  type="button"
                  className="data-row"
                  disabled={rateRefresh.isRefreshing}
                  onClick={() => fileInput.current?.click()}
                >
                  <span className="setting-icon"><ArrowUpFromLine /></span>
                  <span className="row-label">
                    <strong>Restore backup</strong>
                    <small>Replace your data with a NetNest JSON backup.</small>
                  </span>
                  <ChevronRight className="row-chevron" />
                </button>
                <button
                  type="button"
                  className="data-row reset-action"
                  disabled={rateRefresh.isRefreshing}
                  onClick={() => setShowReset(true)}
                >
                  <span className="setting-icon"><Trash2 /></span>
                  <span className="row-label">
                    <strong>Clear local data</strong>
                    <small>Delete your portfolio and reset settings on this device.</small>
                  </span>
                  <ChevronRight className="row-chevron" />
                </button>
              </div>
              <input ref={fileInput} aria-label="Backup file" hidden type="file" accept="application/json,.json" onChange={importData} />
            </section>
          </div>
        </main>
      </IonContent>

      {pendingBackup && (
        <IonAlert
          isOpen
          header="Restore this backup?"
          subHeader={[
            formatCount(pendingBackup.holdings.length, 'holding'),
            formatCount(pendingBackup.transactions.length, 'transaction'),
            formatCount(pendingBackup.rates.length, 'rate'),
            formatCount(pendingBackup.snapshots.length, 'snapshot'),
          ].join(' · ')}
          message="This will replace your holdings, transactions, rates, snapshots, and settings on this device."
          buttons={[
            { text: 'Cancel', role: 'cancel' },
            {
              text: 'Restore',
              role: 'destructive',
              handler: () => {
                restoreBackup(pendingBackup);
                setToast('Backup restored');
              },
            },
          ]}
          onDidDismiss={() => setPendingBackup(null)}
        />
      )}
      <IonAlert
        isOpen={showReset}
        header="Clear local data?"
        message="This permanently deletes your holdings, transactions, rates, snapshots, and settings on this device. Export a backup first if you want to keep them."
        buttons={[
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'Clear data',
            role: 'destructive',
            handler: () => {
              resetState();
              setToast('Local data cleared');
            },
          },
        ]}
        onDidDismiss={() => setShowReset(false)}
      />
      <IonToast
        isOpen={Boolean(toast)}
        message={toast}
        duration={2200}
        position="top"
        onDidDismiss={() => setToast('')}
      />
    </IonPage>
  );
};
