import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import {
  fetchLatestRates,
  type RateRefreshProgress,
  type RateRefreshResult,
  type RateTarget,
} from './rateProviders';

interface CompletedRefresh extends RateRefreshResult {
  baseCurrency: string;
  date: string;
  id?: string;
}

interface RateRefreshPlugin {
  pending(): Promise<{ pending: boolean }>;
  refresh(options: { rates: RateTarget[]; baseCurrency: string }): Promise<CompletedRefresh & { id: string }>;
  addListener(event: 'progress', listener: (progress: RateRefreshProgress) => void): Promise<PluginListenerHandle>;
  acknowledge(options: { id: string }): Promise<void>;
}

const androidRates = registerPlugin<RateRefreshPlugin>('RateRefresh');

export const hasPendingRefresh = async () => {
  if (Capacitor.getPlatform() !== 'android') return false;
  try {
    return (await androidRates.pending()).pending;
  } catch {
    // A manual refresh also attaches to any outstanding job.
    console.warn('Could not check for a pending rate update.');
    return false;
  }
};

export const acknowledgeRefresh = (id: string) => {
  void androidRates.acknowledge({ id }).catch(() => {
    console.warn('Could not clear the completed rate update.');
  });
};

export const runRateRefresh = async (
  rates: RateTarget[],
  baseCurrency: string,
  onProgress: (progress: RateRefreshProgress) => void,
): Promise<CompletedRefresh> => {
  const baseOnly = rates.every(({ symbol }) => symbol === baseCurrency);
  if (Capacitor.getPlatform() !== 'android' || (baseOnly && !(await hasPendingRefresh()))) {
    const result = await fetchLatestRates(rates, baseCurrency, onProgress);
    return { ...result, baseCurrency, date: new Date().toISOString() };
  }

  // Start work on the same turn as the tap, even if the activity is about to pause.
  const listener = androidRates.addListener('progress', onProgress).catch(() => {
    console.warn('Rate update progress is unavailable.');
  });
  try {
    return await androidRates.refresh({
      rates: rates.map(({ symbol, kind }) => ({ symbol, kind })),
      baseCurrency,
    });
  } finally {
    void listener.then((handle) => handle?.remove()).catch(() => {
      console.warn('Could not remove the rate update listener.');
    });
  }
};
