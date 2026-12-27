import type { AssetRate, Holding, HoldingCategory, Snapshot } from '../types';

export interface AllocationSlice {
  key: string;
  label: string;
  value: number;
  color: string;
  percentage: number;
}

export const CATEGORY_COLORS: Record<HoldingCategory, string> = {
  Banking: '#ffb047',
  Savings: '#6696ef',
  Investments: '#129877',
  Cash: '#a288ea',
  Illiquid: '#45b9c2',
  Liabilities: '#e26960',
  Other: '#8a96a9',
};

export const getHoldingValue = (holding: Holding, rates: AssetRate[]): number => {
  const assetRate = rates.find(({ symbol }) => symbol === holding.symbol)?.rate ?? 0;
  const grossValue = holding.balance * assetRate;
  return holding.category === 'Liabilities' ? -Math.abs(grossValue) : grossValue;
};

export const isIncludedInNetWorth = (holding: Holding, includeIlliquid = false): boolean =>
  includeIlliquid || holding.category !== 'Illiquid';

export const getNetWorthBreakdown = (
  holdings: Holding[],
  rates: AssetRate[],
): Pick<Snapshot, 'amount' | 'illiquid_amount'> =>
  holdings.reduce(
    (breakdown, holding) => {
      const value = getHoldingValue(holding, rates);
      if (holding.category === 'Illiquid') breakdown.illiquid_amount += value;
      else breakdown.amount += value;
      return breakdown;
    },
    { amount: 0, illiquid_amount: 0 },
  );

export const getSnapshotValue = (
  snapshot: Pick<Snapshot, 'amount' | 'illiquid_amount'>,
  includeIlliquid = false,
): number =>
  snapshot.amount + (includeIlliquid ? snapshot.illiquid_amount : 0);

export const getNetWorth = (
  holdings: Holding[],
  rates: AssetRate[],
  includeIlliquid = false,
): number =>
  getSnapshotValue(getNetWorthBreakdown(holdings, rates), includeIlliquid);

export const getCategoryAllocation = (
  holdings: Holding[],
  rates: AssetRate[],
  includeIlliquid = false,
): AllocationSlice[] => {
  const totals = new Map<HoldingCategory, number>();
  holdings.filter((holding) => isIncludedInNetWorth(holding, includeIlliquid)).forEach((holding) => {
    totals.set(holding.category, (totals.get(holding.category) ?? 0) + getHoldingValue(holding, rates));
  });
  const totalMagnitude = [...totals.values()].reduce((sum, value) => sum + Math.abs(value), 0);

  return [...totals.entries()]
    .map(([category, value]) => ({
      key: category,
      label: category,
      value,
      color: CATEGORY_COLORS[category],
      percentage: totalMagnitude > 0 ? (Math.abs(value) / totalMagnitude) * 100 : 0,
    }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
};

export const getSymbolAllocation = (
  holdings: Holding[],
  rates: AssetRate[],
  includeIlliquid = false,
): AllocationSlice[] => {
  const totals = new Map<string, number>();
  holdings.filter((holding) => isIncludedInNetWorth(holding, includeIlliquid)).forEach((holding) => {
    totals.set(holding.symbol, (totals.get(holding.symbol) ?? 0) + getHoldingValue(holding, rates));
  });
  const totalMagnitude = [...totals.values()].reduce((sum, value) => sum + Math.abs(value), 0);

  return [...totals.entries()]
    .map(([symbol, value]) => ({
      key: symbol,
      label: symbol,
      value,
      color: rates.find((rate) => rate.symbol === symbol)?.color ?? '#8b93a7',
      percentage: totalMagnitude > 0 ? (Math.abs(value) / totalMagnitude) * 100 : 0,
    }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
};

export const formatMoney = (
  value: number,
  currency: string,
  options: { hidden?: boolean; compact?: boolean; maximumFractionDigits?: number } = {},
): string => {
  if (options.hidden) return '••••••';
  const maximumFractionDigits = options.maximumFractionDigits ?? (Math.abs(value) < 1000 ? 2 : 0);

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: options.compact ? 'compact' : 'standard',
      minimumFractionDigits: options.compact ? 0 : Math.min(2, maximumFractionDigits),
      maximumFractionDigits,
    }).format(value);
  } catch {
    return `${currency} ${new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(value)}`;
  }
};

const quantityFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 12 });

export const formatQuantity = (value: number): string =>
  value !== 0 && Math.abs(value) < 1e-12 ? String(value) : quantityFormat.format(value);

export const formatCount = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

export const formatRate = (value: number): string =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);

export const getChange = (current: number, previous?: number) => {
  if (previous === undefined || previous === 0) return { amount: 0, percentage: 0, hasComparison: false };
  return {
    amount: current - previous,
    percentage: ((current - previous) / previous) * 100,
    hasComparison: true,
  };
};

export const formatChangePercent = (percentage: number): string => {
  const magnitude = Math.abs(percentage);
  if (magnitude === 0) return '0.0%';
  if (magnitude < 0.01) return percentage > 0 ? 'Up <0.01%' : 'Down <0.01%';
  const sign = percentage > 0 ? '+' : '−';
  return `${sign}${magnitude.toFixed(magnitude < 0.1 ? 2 : 1)}%`;
};

export const formatSnapshotDate = (date: string): string =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date));
