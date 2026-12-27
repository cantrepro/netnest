import { ArrowLeft, ChevronDown, Coins, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { canChooseInitialCurrency, initialCurrencies } from '../data/initialState';
import { useTracker } from '../state/TrackerContext';

interface AppHeaderProps {
  title: string;
  onBack?: () => void;
  children?: ReactNode;
}

export const AppHeader = ({ title, onBack, children }: AppHeaderProps) => (
  <div className="page-heading">
    <div className="page-title">
      {onBack && (
        <button type="button" className="icon-button header-leading-action" onClick={onBack} aria-label="Back to Overview">
          <ArrowLeft />
        </button>
      )}
      <h1>{title}</h1>
    </div>
    {children && <div className="page-actions">{children}</div>}
  </div>
);

export const RefreshRatesButton = () => {
  const { state, rateRefresh, refreshRates } = useTracker();
  const { isRefreshing, completed, total } = rateRefresh;
  if (state.rates.length === 1 && !isRefreshing) return null;

  return (
    <button
      type="button"
      className="button refresh-rates-card"
      disabled={isRefreshing}
      aria-busy={isRefreshing}
      onClick={() => void refreshRates()}
    >
      <RefreshCw className={isRefreshing ? 'is-spinning' : undefined} />
      <span>{isRefreshing ? `Updating ${completed}/${total}` : 'Update rates'}</span>
    </button>
  );
};

export const CurrencyFlag = ({ symbol }: { symbol: string }) => {
  if (symbol === 'USD' || symbol === 'EUR' || symbol === 'AZN') {
    return <img className="currency-flag" src={`${import.meta.env.BASE_URL}flags/${symbol}.svg`} alt="" />;
  }
  return <Coins aria-hidden="true" />;
};

export const BaseCurrencySelect = ({ fullName = false }: { fullName?: boolean }) => {
  const { state, changeBaseCurrency, rateRefresh } = useTracker();
  const { baseCurrency } = state.settings;
  const currencies = state.rates.filter(({ kind }) => kind === 'currency');
  const base = currencies.find(({ symbol }) => symbol === baseCurrency);
  const choices = canChooseInitialCurrency(state)
    ? [...currencies, ...initialCurrencies.filter(({ symbol }) => symbol !== baseCurrency)]
    : currencies;

  return (
    <label className="select-field currency-select">
      <CurrencyFlag symbol={baseCurrency} />
      <span>{baseCurrency}{fullName && base ? ` · ${base.name}` : ''}</span>
      <ChevronDown aria-hidden="true" />
      <select
        aria-label={fullName ? 'Portfolio base currency' : 'Base currency'}
        value={baseCurrency}
        disabled={rateRefresh.isRefreshing}
        onChange={(event) => changeBaseCurrency(event.target.value)}
      >
        {choices.map(({ symbol, name }) => (
          <option key={symbol} value={symbol}>{symbol} · {name}</option>
        ))}
      </select>
    </label>
  );
};
