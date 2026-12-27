import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { baseRate, canChooseInitialCurrency, createInitialState, defaultSettings, initialCurrencies } from '../data/initialState';
import { getNetWorthBreakdown } from '../domain/calculations';
import { applyTransaction, involvesHolding, validTransactions, type TransactionAction } from '../domain/transactions';
import { ratesAreDifferent, type RateRefreshSuccess } from '../services/rateProviders';
import { acknowledgeRefresh, hasPendingRefresh, runRateRefresh } from '../services/rateRefresh';
import type {
  AssetRate,
  Holding,
  HoldingDraft,
  RateDraft,
  Snapshot,
  SnapshotDraft,
  ThemeMode,
  TrackerState,
  TransactionDraft,
} from '../types';
import { HOLDING_CATEGORIES } from '../types';

const STORAGE_KEY = 'netnest.tracker.v1';

type Action =
  | TransactionAction
  | { type: 'ADD_HOLDING'; payload: Holding }
  | { type: 'UPDATE_HOLDING'; payload: Holding }
  | { type: 'REMOVE_HOLDING'; payload: string }
  | { type: 'ADD_RATE'; payload: AssetRate }
  | { type: 'UPDATE_RATE'; payload: AssetRate }
  | { type: 'REMOVE_RATE'; payload: string }
  | { type: 'CHANGE_BASE'; payload: string }
  | { type: 'SET_PRIVACY'; payload: boolean }
  | { type: 'SET_COMPACT'; payload: boolean }
  | { type: 'SET_INCLUDE_ILLIQUID'; payload: boolean }
  | { type: 'SET_THEME'; payload: ThemeMode }
  | {
      type: 'APPLY_RATE_REFRESH';
      payload: {
        baseCurrency: string;
        updates: RateRefreshSuccess[];
        id: string;
        date: string;
      };
    }
  | { type: 'ADD_SNAPSHOT'; payload: { id: string; date: string; label?: string } }
  | { type: 'UPDATE_SNAPSHOT'; payload: Snapshot }
  | { type: 'REMOVE_SNAPSHOT'; payload: string }
  | { type: 'REPLACE'; payload: TrackerState }
  | { type: 'RESET' };

const makeId = (prefix: string) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

export const trackerReducer = (state: TrackerState, action: Action): TrackerState => {
  switch (action.type) {
    case 'ADD_HOLDING':
      return { ...state, holdings: [action.payload, ...state.holdings] };
    case 'UPDATE_HOLDING': {
      const previous = state.holdings.find(({ id }) => id === action.payload.id);
      if (!previous) return state;
      const changesUnits = previous.symbol !== action.payload.symbol ||
        (previous.category === 'Liabilities') !== (action.payload.category === 'Liabilities');
      if (changesUnits && state.transactions.some((entry) => involvesHolding(entry, previous.id))) return state;
      return {
        ...state,
        holdings: state.holdings.map((holding) =>
          holding.id === action.payload.id ? action.payload : holding,
        ),
      };
    }
    case 'REMOVE_HOLDING':
      if (state.transactions.some((entry) => involvesHolding(entry, action.payload))) return state;
      return { ...state, holdings: state.holdings.filter(({ id }) => id !== action.payload) };
    case 'ADD_TRANSACTION':
    case 'UPDATE_TRANSACTION':
    case 'REMOVE_TRANSACTION':
      return applyTransaction(state, action);
    case 'ADD_RATE':
      return { ...state, rates: [...state.rates, action.payload] };
    case 'UPDATE_RATE':
      return {
        ...state,
        rates: state.rates.map((rate) =>
          rate.symbol === action.payload.symbol ? action.payload : rate,
        ),
      };
    case 'REMOVE_RATE':
      if (state.holdings.some(({ symbol }) => symbol === action.payload) ||
          state.settings.baseCurrency === action.payload) return state;
      return { ...state, rates: state.rates.filter(({ symbol }) => symbol !== action.payload) };
    case 'CHANGE_BASE': {
      if (action.payload === state.settings.baseCurrency) return state;
      if (canChooseInitialCurrency(state)) {
        const currency = initialCurrencies.find(({ symbol }) => symbol === action.payload);
        if (!currency) return state;
        return {
          ...state,
          rates: [baseRate(currency.symbol, currency.name)],
          settings: { ...state.settings, baseCurrency: currency.symbol },
        };
      }
      const pivot = state.rates.find(({ symbol }) => symbol === action.payload);
      if (!pivot || pivot.kind !== 'currency' || pivot.rate <= 0) return state;
      const now = new Date().toISOString();
      const converted = {
        ...state,
        rates: state.rates.map((asset) => ({
          ...asset,
          rate: asset.rate / pivot.rate,
          updatedAt: now,
        })),
        snapshots: state.snapshots.map((snapshot) => ({
          ...snapshot,
          amount: snapshot.amount / pivot.rate,
          illiquid_amount: snapshot.illiquid_amount / pivot.rate,
        })),
        transactions: state.transactions.map((entry) => ({
          ...entry,
          rate: entry.rate / pivot.rate,
        })),
        settings: { ...state.settings, baseCurrency: action.payload },
      };
      // Reject conversions that overflow a rate, snapshot or stored transaction value.
      return isTrackerState(converted) ? converted : state;
    }
    case 'SET_PRIVACY':
      return { ...state, settings: { ...state.settings, privacyMode: action.payload } };
    case 'SET_COMPACT':
      return { ...state, settings: { ...state.settings, compactNumbers: action.payload } };
    case 'SET_INCLUDE_ILLIQUID':
      return { ...state, settings: { ...state.settings, includeIlliquid: action.payload } };
    case 'SET_THEME':
      return { ...state, settings: { ...state.settings, theme: action.payload } };
    case 'APPLY_RATE_REFRESH': {
      if (action.payload.baseCurrency !== state.settings.baseCurrency) return state;
      const updates = new Map(action.payload.updates.map((update) => [update.symbol, update]));
      let hasChangedRate = false;
      const nextRates = state.rates.map((asset) => {
        const update = updates.get(asset.symbol);
        if (!update || !Number.isFinite(update.rate) || update.rate <= 0) return asset;
        const changed = ratesAreDifferent(asset.rate, update.rate);
        hasChangedRate ||= changed;
        return {
          ...asset,
          rate: changed ? update.rate : asset.rate,
          updatedAt: action.payload.date,
        };
      });
      if (!hasChangedRate) return { ...state, rates: nextRates };
      return {
        ...state,
        rates: nextRates,
        snapshots: [
          ...state.snapshots,
          {
            id: action.payload.id,
            date: action.payload.date,
            ...getNetWorthBreakdown(state.holdings, nextRates),
            label: 'Rates updated',
          },
        ],
      };
    }
    case 'ADD_SNAPSHOT':
      return {
        ...state,
        snapshots: [
          ...state.snapshots,
          {
            ...action.payload,
            ...getNetWorthBreakdown(state.holdings, state.rates),
          },
        ],
      };
    case 'UPDATE_SNAPSHOT':
      return {
        ...state,
        snapshots: state.snapshots.map((snapshot) =>
          snapshot.id === action.payload.id ? action.payload : snapshot,
        ),
      };
    case 'REMOVE_SNAPSHOT':
      return { ...state, snapshots: state.snapshots.filter(({ id }) => id !== action.payload) };
    case 'REPLACE':
      return action.payload;
    case 'RESET':
      return createInitialState();
    default:
      return state;
  }
};

const normalizeState = (state: TrackerState): TrackerState => ({
  ...state,
  schemaVersion: 4,
  transactions: state.transactions ?? [],
  settings: { ...defaultSettings, ...state.settings },
  snapshots: Array.isArray(state.snapshots)
    ? state.snapshots.map((snapshot) => ({
        ...snapshot,
        illiquid_amount: Number.isFinite(snapshot.illiquid_amount)
          ? snapshot.illiquid_amount
          : 0,
      }))
    : [],
});

const isTrackerState = (value: unknown): value is TrackerState => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<TrackerState>;
  if (candidate.schemaVersion !== undefined && ![1, 2, 3, 4].includes(candidate.schemaVersion)) return false;
  if (!Array.isArray(candidate.rates) || !Array.isArray(candidate.holdings) || !Array.isArray(candidate.snapshots)) {
    return false;
  }
  const settings = candidate.settings;
  if (!settings || typeof settings.baseCurrency !== 'string') return false;
  if ([settings.privacyMode, settings.compactNumbers, settings.includeIlliquid]
    .some((value) => value !== undefined && typeof value !== 'boolean')) return false;
  if (settings.theme !== undefined && !['system', 'light', 'dark'].includes(settings.theme)) return false;
  if (
    !candidate.rates.every(
      (item) =>
        item &&
        typeof item.symbol === 'string' &&
        /^[A-Z0-9.-]{2,10}$/.test(item.symbol) &&
        typeof item.name === 'string' &&
        item.name.trim() &&
        (item.color === undefined || (typeof item.color === 'string' && /^#[a-f0-9]{6}$/i.test(item.color))) &&
        (item.kind === 'currency' || item.kind === 'security') &&
        Number.isFinite(item.rate) &&
        item.rate > 0,
    )
  ) {
    return false;
  }
  const symbols = new Set(candidate.rates.map((item) => item.symbol));
  const base = candidate.rates.find(({ symbol }) => symbol === settings.baseCurrency);
  if (symbols.size !== candidate.rates.length || base?.kind !== 'currency' || base.rate !== 1) return false;
  if (
    !candidate.holdings.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        item.id.trim() &&
        typeof item.name === 'string' &&
        item.name.trim() &&
        (item.note === undefined || typeof item.note === 'string') &&
        symbols.has(item.symbol) &&
        Number.isFinite(item.balance) &&
        item.balance >= 0 &&
        HOLDING_CATEGORIES.includes(item.category),
    )
  ) {
    return false;
  }
  if (new Set(candidate.holdings.map(({ id }) => id)).size !== candidate.holdings.length) return false;
  if ((candidate.schemaVersion === 4 || candidate.transactions !== undefined) &&
      !validTransactions(candidate.transactions, candidate.holdings)) return false;
  return candidate.snapshots.every(
    (snapshot) =>
      snapshot &&
      typeof snapshot.id === 'string' &&
      snapshot.id.trim() &&
      typeof snapshot.date === 'string' &&
      Number.isFinite(snapshot.amount) &&
      (snapshot.illiquid_amount === undefined || Number.isFinite(snapshot.illiquid_amount)),
  ) && new Set(candidate.snapshots.map(({ id }) => id)).size === candidate.snapshots.length;
};

export const parseBackup = (value: unknown): TrackerState | null => {
  const candidate = value && typeof value === 'object' && 'state' in value ? value.state : value;
  if (!isTrackerState(candidate)) return null;
  if (candidate.snapshots.some(({ date, label }) =>
    !Number.isFinite(Date.parse(date)) || (label != null && typeof label !== 'string'),
  )) return null;
  return normalizeState(candidate);
};

const loadState = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { state: createInitialState(), recovery: false };
    const state = parseBackup(JSON.parse(raw));
    if (state) return { state, recovery: false };
  } catch {
    // Keep unreadable data untouched until an explicit restore or reset.
  }
  return { state: createInitialState(), recovery: true };
};

interface TrackerContextValue {
  state: TrackerState;
  storageWarning: string;
  addHolding: (draft: HoldingDraft) => void;
  updateHolding: (id: string, draft: HoldingDraft) => void;
  removeHolding: (id: string) => void;
  addTransaction: (draft: TransactionDraft) => void;
  updateTransaction: (id: string, draft: TransactionDraft) => void;
  removeTransaction: (id: string) => void;
  addRate: (draft: RateDraft) => boolean;
  updateRate: (symbol: string, draft: RateDraft) => void;
  removeRate: (symbol: string) => boolean;
  changeBaseCurrency: (symbol: string) => void;
  setPrivacyMode: (enabled: boolean) => void;
  setCompactNumbers: (enabled: boolean) => void;
  setIncludeIlliquid: (enabled: boolean) => void;
  setTheme: (theme: ThemeMode) => void;
  rateRefresh: RateRefreshState;
  refreshRates: () => Promise<void>;
  clearRateRefreshMessage: () => void;
  addSnapshot: (label?: string) => void;
  updateSnapshot: (id: string, draft: SnapshotDraft) => void;
  removeSnapshot: (id: string) => void;
  restoreBackup: (backup: TrackerState) => void;
  resetState: () => void;
}

interface RateRefreshState {
  isRefreshing: boolean;
  completed: number;
  total: number;
  currentSymbol: string;
  message: string;
}

const initialRateRefresh: RateRefreshState = {
  isRefreshing: false,
  completed: 0,
  total: 0,
  currentSymbol: '',
  message: '',
};

const TrackerContext = createContext<TrackerContextValue | null>(null);

export const TrackerProvider = ({ children }: PropsWithChildren) => {
  const [initial] = useState(loadState);
  const [recovery, setRecovery] = useState(initial.recovery);
  const [saveFailed, setSaveFailed] = useState(false);
  const [state, dispatch] = useReducer(trackerReducer, initial.state);
  const [rateRefresh, setRateRefresh] = useState(initialRateRefresh);
  const stateRef = useRef(state);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const pendingAcknowledgement = useRef<string | undefined>(undefined);
  stateRef.current = state;

  const releaseRefresh = useCallback(() => {
    if (pendingAcknowledgement.current) {
      acknowledgeRefresh(pendingAcknowledgement.current);
      pendingAcknowledgement.current = undefined;
    }
  }, []);

  useEffect(() => {
    if (recovery) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveFailed(false);
      // Retain the native result through activity recreation until the tracker is saved.
      releaseRefresh();
    } catch {
      setSaveFailed(true);
    }
  }, [state, releaseRefresh, recovery]);

  const addHolding = useCallback((draft: HoldingDraft) => {
    dispatch({
      type: 'ADD_HOLDING',
      payload: { ...draft, id: makeId('holding'), updatedAt: new Date().toISOString() },
    });
  }, []);

  const updateHolding = useCallback((id: string, draft: HoldingDraft) => {
    dispatch({
      type: 'UPDATE_HOLDING',
      payload: { ...draft, id, updatedAt: new Date().toISOString() },
    });
  }, []);

  const addRate = useCallback(
    (draft: RateDraft) => {
      if (state.rates.some(({ symbol }) => symbol === draft.symbol)) return false;
      dispatch({ type: 'ADD_RATE', payload: { ...draft, updatedAt: new Date().toISOString() } });
      return true;
    },
    [state.rates],
  );

  const updateRate = useCallback((symbol: string, draft: RateDraft) => {
    const isBase = symbol === state.settings.baseCurrency;
    dispatch({
      type: 'UPDATE_RATE',
      payload: {
        ...draft,
        symbol,
        kind: isBase ? 'currency' : draft.kind,
        rate: isBase ? 1 : draft.rate,
        updatedAt: new Date().toISOString(),
      },
    });
  }, [state.settings.baseCurrency]);

  const removeRate = useCallback(
    (symbol: string) => {
      const inUse = state.holdings.some((holding) => holding.symbol === symbol);
      if (inUse || state.settings.baseCurrency === symbol) return false;
      dispatch({ type: 'REMOVE_RATE', payload: symbol });
      return true;
    },
    [state.holdings, state.settings.baseCurrency],
  );

  const refreshRates = useCallback((): Promise<void> => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;

    // A new request supersedes an in-memory update that could not be saved.
    releaseRefresh();
    const sourceState = stateRef.current;
    const total = sourceState.rates.filter(
      ({ symbol }) => symbol !== sourceState.settings.baseCurrency,
    ).length;
    const operation = (async () => {
      setRateRefresh({
        isRefreshing: true,
        completed: 0,
        total,
        currentSymbol: '',
        message: '',
      });
      try {
        const result = await runRateRefresh(
          sourceState.rates,
          sourceState.settings.baseCurrency,
          ({ completed, total: progressTotal, symbol }) => {
            setRateRefresh((current) => ({
              ...current,
              completed,
              total: progressTotal,
              currentSymbol: symbol,
            }));
          },
        );
        const currentState = stateRef.current;
        if (currentState.settings.baseCurrency !== result.baseCurrency) {
          if (result.id) acknowledgeRefresh(result.id);
          setRateRefresh({
            isRefreshing: false,
            completed: total,
            total,
            currentSymbol: '',
            message: 'The base currency changed during refresh. Run the update again.',
          });
          return;
        }
        const currentRates = new Map(currentState.rates.map((rate) => [rate.symbol, rate.rate]));
        const changedCount = result.successes.filter((update) => {
          const current = currentRates.get(update.symbol);
          return current !== undefined && ratesAreDifferent(current, update.rate);
        }).length;
        pendingAcknowledgement.current = result.id;
        dispatch({
          type: 'APPLY_RATE_REFRESH',
          payload: {
            baseCurrency: result.baseCurrency,
            updates: result.successes,
            id: result.id ? `snapshot-${result.id}` : makeId('snapshot'),
            date: result.date,
          },
        });

        const failedSymbols = result.failures.map(({ symbol }) => symbol);
        const visibleFailures = failedSymbols.slice(0, 4).join(', ');
        const extraFailureCount = Math.max(0, failedSymbols.length - 4);
        const formattedFailures = `${visibleFailures}${
          extraFailureCount ? ` +${extraFailureCount} more` : ''
        }`;
        const failureSummary = failedSymbols.length
          ? ` Couldn’t update ${formattedFailures}.`
          : '';
        let message: string;
        if (!total) {
          message = 'There are no non-base rates to update.';
        } else if (!result.successes.length) {
          message = `Couldn’t update any rates${formattedFailures ? ` (${formattedFailures})` : ''}.`;
        } else if (changedCount) {
          message = `Updated ${changedCount} ${changedCount === 1 ? 'rate' : 'rates'} and saved one snapshot.${failureSummary}`;
        } else {
          message = `Fetched rates are already current.${failureSummary}`;
        }
        setRateRefresh({
          isRefreshing: false,
          completed: total,
          total,
          currentSymbol: '',
          message,
        });
      } catch {
        setRateRefresh({
          isRefreshing: false,
          completed: 0,
          total,
          currentSymbol: '',
          message: 'Could not update rates. Check your connection and try again.',
        });
      }
    })().finally(() => {
      refreshPromiseRef.current = null;
    });
    refreshPromiseRef.current = operation;
    return operation;
  }, [releaseRefresh]);

  useEffect(() => {
    let mounted = true;
    void hasPendingRefresh().then((pending) => {
      if (mounted && pending) void refreshRates();
    });
    return () => { mounted = false; };
  }, [refreshRates]);

  const value = useMemo<TrackerContextValue>(
    () => ({
      state,
      storageWarning: recovery
        ? 'Could not read saved data. Changes will not be saved. Restore a backup or clear local data in Settings.'
        : saveFailed ? 'Changes could not be saved on this device. Export a backup before leaving.' : '',
      addHolding,
      updateHolding,
      removeHolding: (id) => dispatch({ type: 'REMOVE_HOLDING', payload: id }),
      addTransaction: (draft) => dispatch({
        type: 'ADD_TRANSACTION',
        payload: { ...draft, id: makeId('transaction') },
        nextId: draft.repeat && draft.status === 'posted' ? makeId('transaction') : undefined,
        updatedAt: new Date().toISOString(),
      }),
      updateTransaction: (id, draft) => dispatch({
        type: 'UPDATE_TRANSACTION', payload: { ...draft, id }, updatedAt: new Date().toISOString(),
        nextId: draft.repeat && draft.status === 'posted' ? makeId('transaction') : undefined,
      }),
      removeTransaction: (id) => dispatch({
        type: 'REMOVE_TRANSACTION', payload: id, updatedAt: new Date().toISOString(),
      }),
      addRate,
      updateRate,
      removeRate,
      changeBaseCurrency: (symbol) => dispatch({ type: 'CHANGE_BASE', payload: symbol }),
      setPrivacyMode: (enabled) => dispatch({ type: 'SET_PRIVACY', payload: enabled }),
      setCompactNumbers: (enabled) => dispatch({ type: 'SET_COMPACT', payload: enabled }),
      setIncludeIlliquid: (enabled) =>
        dispatch({ type: 'SET_INCLUDE_ILLIQUID', payload: enabled }),
      setTheme: (theme) => dispatch({ type: 'SET_THEME', payload: theme }),
      rateRefresh,
      refreshRates,
      clearRateRefreshMessage: () =>
        setRateRefresh((current) => ({ ...current, message: '' })),
      addSnapshot: (label) =>
        dispatch({
          type: 'ADD_SNAPSHOT',
          payload: { id: makeId('snapshot'), date: new Date().toISOString(), label },
        }),
      updateSnapshot: (id, draft) =>
        dispatch({ type: 'UPDATE_SNAPSHOT', payload: { ...draft, id } }),
      removeSnapshot: (id) => dispatch({ type: 'REMOVE_SNAPSHOT', payload: id }),
      restoreBackup: (backup) => {
        setRecovery(false);
        dispatch({ type: 'REPLACE', payload: backup });
      },
      resetState: () => {
        setRecovery(false);
        dispatch({ type: 'RESET' });
      },
    }),
    [
      state,
      recovery,
      saveFailed,
      addHolding,
      updateHolding,
      addRate,
      updateRate,
      removeRate,
      rateRefresh,
      refreshRates,
    ],
  );

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
};

export const useTracker = () => {
  const context = useContext(TrackerContext);
  if (!context) throw new Error('useTracker must be used inside TrackerProvider');
  return context;
};
