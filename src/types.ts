export const HOLDING_CATEGORIES = [
  'Banking',
  'Savings',
  'Investments',
  'Cash',
  'Illiquid',
  'Liabilities',
  'Other',
] as const;

export type HoldingCategory = (typeof HOLDING_CATEGORIES)[number];
export type AssetKind = 'currency' | 'security';
export type ThemeMode = 'system' | 'light' | 'dark';
export type AppTab = 'overview' | 'holdings' | 'transactions' | 'snapshots' | 'rates' | 'settings';
export type AppView = AppTab | 'net-worth-chart';

export interface AssetRate {
  symbol: string;
  name: string;
  kind: AssetKind;
  rate: number;
  color: string;
  updatedAt: string;
}

export interface Holding {
  id: string;
  name: string;
  symbol: string;
  balance: number;
  category: HoldingCategory;
  note?: string;
  updatedAt: string;
}

export interface Snapshot {
  id: string;
  date: string;
  amount: number;
  illiquid_amount: number;
  label?: string;
}

export type SnapshotDraft = Omit<Snapshot, 'id'>;

export type TransactionType = 'income' | 'expense' | 'transfer';
// A recorded entry is already reflected in the user's opening balances.
export type TransactionStatus = 'posted' | 'pending' | 'recorded';
export type RepeatInterval = 'weekly' | 'biweekly' | 'monthly' | 'yearly';
export interface TransactionRepeat {
  interval: RepeatInterval;
  // Keep the original day through short months, e.g. Jan 31 → Feb 28 → Mar 31.
  day: number;
}

export interface TransactionDraft {
  type: TransactionType;
  status: TransactionStatus;
  date: string;
  category: string;
  description?: string;
  note?: string;
  repeat?: TransactionRepeat;
  holdingId: string;
  amount: number;
  // Transfers store both legs in their own units. Fees are extra source units.
  toHoldingId?: string;
  toAmount?: number;
  fee?: number;
}

export interface Transaction extends TransactionDraft {
  id: string;
  /** Value of one source unit in the portfolio base currency at entry. */
  rate: number;
}

export interface TrackerSettings {
  baseCurrency: string;
  privacyMode: boolean;
  compactNumbers: boolean;
  includeIlliquid: boolean;
  theme: ThemeMode;
}

export interface TrackerState {
  schemaVersion: 4;
  rates: AssetRate[];
  holdings: Holding[];
  transactions: Transaction[];
  snapshots: Snapshot[];
  settings: TrackerSettings;
}

export type HoldingDraft = Omit<Holding, 'id' | 'updatedAt'>;
export type RateDraft = Omit<AssetRate, 'updatedAt'>;
