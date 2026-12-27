import {
  IonApp,
  IonSpinner,
  IonToast,
  setupIonicReact,
} from '@ionic/react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  actionSheetController,
  alertController,
  modalController,
  popoverController,
} from '@ionic/core/components';
import {
  ArrowLeftRight,
  History,
  LayoutGrid,
  Moon,
  ReceiptText,
  Settings,
  Sun,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BaseCurrencySelect } from './components/AppHeader';
import { TrackerProvider, useTracker } from './state/TrackerContext';
import type { AppTab, AppView } from './types';

setupIonicReact({ mode: 'md' });

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const NetWorthChartPage = lazy(() =>
  import('./pages/NetWorthChartPage').then((module) => ({ default: module.NetWorthChartPage })),
);
const HoldingsPage = lazy(() =>
  import('./pages/HoldingsPage').then((module) => ({ default: module.HoldingsPage })),
);
const TransactionsPage = lazy(() =>
  import('./pages/TransactionsPage').then((module) => ({ default: module.TransactionsPage })),
);
const RatesPage = lazy(() =>
  import('./pages/RatesPage').then((module) => ({ default: module.RatesPage })),
);
const SnapshotsPage = lazy(() =>
  import('./pages/SnapshotsPage').then((module) => ({ default: module.SnapshotsPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);

const ThemeToggle = () => {
  const { state, setTheme } = useTracker();
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const dark = state.settings.theme === 'dark' || (state.settings.theme === 'system' && media.matches);
      setIsDark(dark);
      document.documentElement.classList.toggle('ion-palette-dark', dark);
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#15231f' : '#ffffff');
    };
    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [state.settings.theme]);

  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    >
      {isDark ? <Sun /> : <Moon />}
    </button>
  );
};

const RateRefreshToast = () => {
  const { rateRefresh, clearRateRefreshMessage } = useTracker();
  const hasFailure = /couldn’t|could not|no rates/i.test(rateRefresh.message);

  return (
    <IonToast
      isOpen={Boolean(rateRefresh.message)}
      message={rateRefresh.message}
      duration={4200}
      position="top"
      color={hasFailure ? 'warning' : undefined}
      onDidDismiss={clearRateRefreshMessage}
    />
  );
};

const tabs: { id: AppTab; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'holdings', label: 'Holdings', icon: Wallet },
  { id: 'transactions', label: 'Transactions', icon: ReceiptText },
  { id: 'snapshots', label: 'Snapshots', icon: History },
  { id: 'rates', label: 'Rates', icon: ArrowLeftRight },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const getViewFromHash = (): AppView => {
  const requested = window.location.hash.replace('#', '');
  if (requested === 'net-worth-chart') return requested;
  return tabs.some(({ id }) => id === requested) ? (requested as AppTab) : 'overview';
};

const TabbedApp = () => {
  const { storageWarning } = useTracker();
  const [activeView, setActiveView] = useState<AppView>(getViewFromHash);
  const [transactionHolding, setTransactionHolding] = useState('');
  const activeViewRef = useRef(activeView);
  const viewHistory = useRef<AppView[]>(
    activeView === 'overview' ? ['overview'] : ['overview', activeView],
  );

  const showView = useCallback((view: AppView) => {
    activeViewRef.current = view;
    setActiveView(view);
  }, []);

  const navigate = useCallback((view: AppView) => {
    if (activeViewRef.current === view) return;
    if (Capacitor.isNativePlatform()) {
      viewHistory.current.push(view);
      window.history.replaceState(null, '', `#${view}`);
    } else {
      window.history.pushState({ netnestFrom: activeViewRef.current }, '', `#${view}`);
    }
    showView(view);
  }, [showView]);

  const viewHoldingTransactions = (id: string) => {
    setTransactionHolding(id);
    navigate('transactions');
  };

  useEffect(() => {
    if (activeView !== 'transactions') setTransactionHolding('');
  }, [activeView]);

  const goBack = useCallback(() => {
    if (!Capacitor.isNativePlatform() && window.history.state?.netnestFrom === 'overview') {
      window.history.back();
      return;
    }
    if (viewHistory.current.length > 1) viewHistory.current.pop();
    const previous = viewHistory.current.at(-1) ?? 'overview';
    window.history.replaceState(null, '', `#${previous}`);
    showView(previous);
  }, [showView]);

  useEffect(() => {
    const title = tabs.find(({ id }) => id === activeView)?.label ?? 'Net worth trend';
    document.title = `${title} · NetNest`;
  }, [activeView]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      const syncView = () => showView(getViewFromHash());
      window.addEventListener('popstate', syncView);
      window.addEventListener('hashchange', syncView);
      return () => {
        window.removeEventListener('popstate', syncView);
        window.removeEventListener('hashchange', syncView);
      };
    }
    const listener = CapacitorApp.addListener('backButton', async () => {
      const overlays = (
        await Promise.all([
          alertController.getTop(),
          actionSheetController.getTop(),
          popoverController.getTop(),
          modalController.getTop(),
        ])
      ).filter((overlay): overlay is NonNullable<typeof overlay> => Boolean(overlay));
      const topOverlay = overlays.sort(
        (left, right) => (right.overlayIndex ?? 0) - (left.overlayIndex ?? 0),
      )[0];
      if (topOverlay) {
        await topOverlay.dismiss(undefined, 'backdrop');
        return;
      }

      if (viewHistory.current.length > 1 || activeViewRef.current !== 'overview') {
        goBack();
        return;
      }
      await CapacitorApp.exitApp();
    });

    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, [goBack, showView]);

  return (
    <div className={activeView === 'net-worth-chart' ? 'tabbed-app detail-view' : 'tabbed-app'}>
      <header className="masthead">
        <div className="masthead-inner">
          <button type="button" className="wordmark" onClick={() => navigate('overview')} aria-label="NetNest home">
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="38" height="38" />
            NetNest
          </button>
          {activeView !== 'net-worth-chart' && (
            <nav className="app-tab-bar" aria-label="Primary navigation">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button
                  type="button"
                  key={id}
                  className={`app-tab tab-${id}`}
                  aria-current={activeView === id ? 'page' : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          )}
          <div className="masthead-tools">
            <BaseCurrencySelect />
            <ThemeToggle />
            {activeView !== 'net-worth-chart' && (
              <button type="button" className="icon-button settings-shortcut" aria-label="Settings"
                aria-current={activeView === 'settings' ? 'page' : undefined} onClick={() => navigate('settings')}>
                <Settings />
              </button>
            )}
          </div>
        </div>
      </header>
      {storageWarning && <p className="storage-warning" role="alert">{storageWarning}</p>}
      <div className="page-outlet">
        <Suspense fallback={<div className="page-loader" role="status"><IonSpinner name="crescent" />Loading…</div>}>
          {activeView === 'overview' && <DashboardPage onNavigate={navigate} onViewTransactions={viewHoldingTransactions} />}
          {activeView === 'net-worth-chart' && <NetWorthChartPage onBack={goBack} />}
          {activeView === 'holdings' && <HoldingsPage onViewTransactions={viewHoldingTransactions} />}
          {activeView === 'transactions' && <TransactionsPage initialHoldingId={transactionHolding} onManageHoldings={() => navigate('holdings')} />}
          {activeView === 'snapshots' && <SnapshotsPage />}
          {activeView === 'rates' && <RatesPage />}
          {activeView === 'settings' && <SettingsPage />}
        </Suspense>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <IonApp>
      <TrackerProvider>
        <TabbedApp />
        <RateRefreshToast />
      </TrackerProvider>
    </IonApp>
  );
}
