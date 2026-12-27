/// <reference types="vitest/jsdom" />
import { Capacitor } from '@capacitor/core';
import { modalController } from '@ionic/core/components';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createPortfolio } from '../tests/fixtures/portfolio';
import { trackerReducer } from './state/TrackerContext';

const nativeApp = vi.hoisted(() => ({ addListener: vi.fn(), exitApp: vi.fn() }));
vi.mock('@capacitor/app', () => ({ App: nativeApp }));

describe('app shell', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('localStorage', jsdom.window.localStorage);
    localStorage.clear();
    localStorage.setItem('netnest.tracker.v1', JSON.stringify(createPortfolio()));
    window.history.replaceState(null, '', '#overview');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const renderApp = async () => {
    await act(async () => root.render(<App />));
    await act(async () => vi.dynamicImportSettled());
  };

  const click = async (selector: string) => {
    const button = container.querySelector<HTMLButtonElement>(selector);
    expect(button, selector).not.toBeNull();
    await act(async () => button!.click());
    await act(async () => vi.dynamicImportSettled());
  };

  const openTab = async (name: string) => {
    const tab = [...container.querySelectorAll<HTMLButtonElement>('nav button')]
      .find((button) => button.textContent === name);
    expect(tab, name).toBeDefined();
    await act(async () => tab!.click());
    await act(async () => vi.dynamicImportSettled());
    expect(tab?.getAttribute('aria-current')).toBe('page');
  };

  const traverseHistory = async (action: () => void) => {
    await act(async () => {
      const arrived = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
      action();
      await arrived;
    });
    await act(async () => vi.dynamicImportSettled());
  };

  const backToOverview = () => traverseHistory(() => {
    container.querySelector<HTMLButtonElement>('.header-leading-action')!.click();
  });

  const select = async (label: string, value: string) => {
    const element = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    await act(async () => {
      element.value = value;
      element.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  it('renders a saved portfolio and primary navigation', async () => {
    await renderApp();
    expect(container.textContent).toContain('Overview');
    expect(container.textContent).toContain('$33,574.38');
    expect(container.textContent).toContain('Holdings');
    expect(container.textContent).toContain('Snapshots');
    expect(container.textContent).toContain('Rates');
    expect(container.textContent).not.toContain('Snapshot history');

    await click('.hero-chart-button');
    expect(container.textContent).toContain('Interactive chart');
    expect(container.textContent).toContain('Touch or hover across the chart');
    expect(container.textContent).toContain('Excluding illiquid');
    expect(container.querySelector('.app-tab-bar')).toBeNull();

    await backToOverview();
    expect(container.querySelector('.worth-hero')).not.toBeNull();

    await openTab('Snapshots');
    expect(container.textContent).toContain('Latest checkpoint');
    expect(container.textContent).toContain('Excluding illiquid');
    expect(container.textContent).toContain('Illiquid amount');

    await openTab('Holdings');
    expect(container.textContent).toContain('All holdings');
    expect(container.textContent).toContain('12 positions');

    await openTab('Rates');
    expect(container.querySelector('.refresh-rates-card')?.textContent).toContain('Update rates');
    expect(container.textContent).not.toContain('Rates are stored on your device');

    await openTab('Settings');
    expect(container.textContent).toContain('Include illiquid assets in net worth');
    expect(container.textContent).not.toContain('Your financial data stays in this app');
  });

  it('keeps the active view in sync with browser back and forward navigation', async () => {
    await renderApp();
    await openTab('Holdings');
    await openTab('Rates');
    await traverseHistory(() => window.history.back());
    expect(window.location.hash).toBe('#holdings');
    expect(container.querySelector('h1')?.textContent).toBe('Holdings');
    await traverseHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#rates');
    expect(container.querySelector('h1')?.textContent).toBe('Rates');
  });

  it('opens Transactions from a deep link and keeps a version 3 portfolio intact', async () => {
    const { transactions: _transactions, ...previous } = createPortfolio();
    const key = 'netnest.tracker.v1';
    localStorage.setItem(key, JSON.stringify({ ...previous, schemaVersion: 3 }));
    window.history.replaceState(null, '', '#transactions');
    await renderApp();
    expect(document.title).toBe('Transactions · NetNest');
    expect(container.querySelector('nav [aria-current]')?.textContent).toBe('Transactions');
    expect(container.textContent).toContain('No transactions yet');
    expect(container.querySelector('[aria-label="Transfer between holdings"]')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(createPortfolio());
    await openTab('Holdings');
    await traverseHistory(() => window.history.back());
    expect(container.querySelector('h1')?.textContent).toBe('Transactions');
  });

  it('offers one floating transaction shortcut on the portfolio screens', async () => {
    await renderApp();
    const shortcut = 'ion-content > ion-fab.transaction-fab ion-fab-button';
    expect(container.querySelectorAll(shortcut)).toHaveLength(1);
    await openTab('Holdings');
    expect(container.querySelectorAll(shortcut)).toHaveLength(1);
    await openTab('Transactions');
    expect(container.querySelectorAll(shortcut)).toHaveLength(1);
    await openTab('Settings');
    expect(container.querySelector(shortcut)).toBeNull();
  });

  it('opens the transaction editor from the floating button without leaving Overview', async () => {
    await renderApp();
    // Keep Ionic's asynchronous overlay animation out of the jsdom navigation test.
    const present = vi.spyOn(customElements.get('ion-modal')!.prototype, 'present').mockResolvedValue(undefined);
    await click('.transaction-fab ion-fab-button');
    await vi.waitFor(() => expect(present).toHaveBeenCalledOnce());
    expect(window.location.hash).toBe('#overview');
    expect(document.querySelectorAll('ion-modal.transaction-modal')).toHaveLength(1);
  });

  it('shows posted activity, filters both legs, separates projections and respects privacy', async () => {
    const updatedAt = '2026-12-10T12:00:00.000Z';
    const state = trackerReducer(createPortfolio(), {
      type: 'ADD_TRANSACTION',
      payload: {
        id: 'tx', holdingId: 'everyday', toHoldingId: 'checking', type: 'transfer',
        status: 'posted', category: 'Savings', amount: 100, toAmount: 74.25, fee: 2,
        date: updatedAt, repeat: { interval: 'monthly', day: 10 },
      },
      nextId: 'next', updatedAt,
    });
    localStorage.setItem('netnest.tracker.v1', JSON.stringify(state));
    await renderApp();
    expect(container.querySelectorAll('.recent-transactions .data-row')).toHaveLength(1);
    await click('.recent-transactions .text-button');
    expect(window.location.hash).toBe('#transactions');
    expect(container.querySelectorAll('button.transaction-grid')).toHaveLength(2);
    expect(container.querySelector('.checkpoint strong')?.textContent).toBe('-$1.50');
    expect(container.querySelector('.flow-totals')?.textContent).toContain('$75.00');
    await click('.flow-totals button:nth-child(2)');
    expect(container.querySelector('.category-breakdown')?.textContent).toContain('Transfer fees');
    await click('.cash-flow .hero-meta button');
    expect(container.querySelector('.checkpoint')?.textContent).toContain('Pending cash flow');
    expect(container.querySelectorAll('button.transaction-grid')).toHaveLength(1);
    await click('.cash-flow .hero-meta button');
    await click('.show-filters');
    await select('Filter by holding', 'checking');
    expect(container.querySelectorAll('button.transaction-grid')).toHaveLength(2);
    await select('Filter by holding', 'everyday');
    expect(container.querySelectorAll('button.transaction-grid')).toHaveLength(2);
    await select('Filter by holding', 'reserve');
    expect(container.textContent).toContain('No matching transactions');
    await openTab('Overview');
    await click('[aria-label="Hide balances"]');
    expect(container.querySelector('.recent-transactions')?.textContent).not.toMatch(/\$|74\.25|100 CAD/);
    await openTab('Transactions');
    expect(container.textContent).not.toMatch(/\$|74\.25|100 CAD|2 CAD|%/);
    expect(container.querySelector('.export-transactions')).toBeNull();
    expect(container.querySelector('.flow-totals button:not(:disabled)')).toBeNull();
  });

  it('shows a useful first step without holdings and does not offer invalid transfers', async () => {
    localStorage.clear();
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    await renderApp();
    expect(container.querySelector('.hero-balance')?.textContent).toBe('$0.00');
    expect(container.textContent).toContain('Add your first holding');
    expect(container.querySelector('.refresh-rates-card')).toBeNull();
    await select('Portfolio base currency', 'EUR');
    expect(container.querySelector('.hero-balance')?.textContent).toBe('€0.00');
    expect(JSON.parse(localStorage.getItem('netnest.tracker.v1')!)).toMatchObject({
      settings: { baseCurrency: 'EUR' }, holdings: [], transactions: [], snapshots: [],
      rates: [{ symbol: 'EUR', rate: 1 }],
    });
    expect(request).not.toHaveBeenCalled();
    expect(container.querySelector('.transaction-fab')).toBeNull();
    await openTab('Transactions');
    expect(container.textContent).toContain('Add a holding first');
    expect(container.querySelector('.transfer-shortcut')).toBeNull();
    expect(container.querySelector('.transaction-fab')).toBeNull();
    await click('.empty-state .button');
    expect(window.location.hash).toBe('#holdings');
    expect(container.querySelector('.transaction-fab')).toBeNull();
  });

  it('leaves empty and invalid saved JSON in recovery mode', async () => {
    localStorage.setItem('netnest.tracker.v1', '');
    await renderApp();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Changes will not be saved');
    expect(localStorage.getItem('netnest.tracker.v1')).toBe('');
  });

  it('protects unreadable transaction data on disk from a silent reset', async () => {
    const original = JSON.stringify({ ...createPortfolio(), transactions: [{ id: 'incomplete' }] });
    localStorage.setItem('netnest.tracker.v1', original);
    await renderApp();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Could not read saved data');
    await click('[aria-label="Hide balances"]');
    expect(localStorage.getItem('netnest.tracker.v1')).toBe(original);
  });

  it('shares one parallel refresh between Overview and Rates and saves a single batch', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const get = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('base=CAD')) await pending;
      return url.includes('stooq')
        ? new Response('Date,Close\n2025-02-02,100')
        : Response.json({ rates: { USD: 1.25 } });
    });
    vi.stubGlobal('fetch', get);

    await renderApp();
    await click('.refresh-rates-card');
    expect(get).toHaveBeenCalledTimes(8);
    expect(container.querySelector('.refresh-rates-card')?.textContent).toContain('Updating 7/8');
    await openTab('Rates');
    expect(container.querySelector('.refresh-rates-card:disabled')).not.toBeNull();
    expect(container.querySelector('.currency-select select:disabled')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('netnest.tracker.v1')!).snapshots).toHaveLength(1);

    await act(async () => finish());
    expect(container.querySelector('.refresh-rates-card:disabled')).toBeNull();
    expect(container.querySelector('.currency-select select:disabled')).toBeNull();
    const saved = JSON.parse(localStorage.getItem('netnest.tracker.v1')!);
    expect(saved.snapshots).toHaveLength(2);
    expect(saved.snapshots[1].label).toBe('Rates updated');
    expect(get).toHaveBeenCalledTimes(8);
  });

  it('dismisses overlays before navigating back and exiting on Android', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    nativeApp.addListener.mockResolvedValue({ remove: vi.fn() });
    await renderApp();
    await openTab('Holdings');
    await openTab('Rates');
    expect(nativeApp.addListener).toHaveBeenCalledWith('backButton', expect.any(Function));
    const back = nativeApp.addListener.mock.calls[0][1] as () => Promise<void>;

    const modal = document.createElement('ion-modal');
    modal.dismiss = vi.fn().mockResolvedValue(true);
    vi.spyOn(modalController, 'getTop').mockResolvedValueOnce(modal);
    await act(back);
    expect(modal.dismiss).toHaveBeenCalledWith(undefined, 'backdrop');
    expect(window.location.hash).toBe('#rates');
    await act(back);
    expect(window.location.hash).toBe('#holdings');
    await act(back);
    expect(window.location.hash).toBe('#overview');
    expect(nativeApp.exitApp).not.toHaveBeenCalled();
    await act(back);
    expect(nativeApp.exitApp).toHaveBeenCalledOnce();
  });

  it('groups the allocation by symbol and expands the full list without changing the total', async () => {
    await renderApp();
    expect(container.querySelector('.allocation-legend')?.textContent).toContain('Investments');
    await select('Group allocation', 'symbol');
    const legend = container.querySelector('.allocation-legend');
    expect(legend?.textContent).toContain('ACME');
    expect(legend?.textContent).toContain('Other assets');
    expect(container.querySelectorAll('.mix-item')).toHaveLength(5);
    await click('.largest-assets [aria-expanded="false"]');
    expect(container.querySelectorAll('.mix-item')).toHaveLength(9);
    expect(container.querySelector('.hero-balance')?.textContent).toBe('$33,574.38');
  });

  it('masks balances, quantities and percentages across pages and in chart descriptions', async () => {
    await renderApp();
    expect(container.textContent).toContain('40.5 ACME');
    await click('[aria-label="Hide balances"]');
    expect(container.textContent).not.toMatch(/\$|%|40\.5 ACME/);
    expect(container.querySelector('.mix-track span')).toBeNull();
    await click('.hero-chart-button');
    expect(container.querySelector('[role="slider"]')?.getAttribute('aria-valuetext')).toContain('••••');
    expect(container.textContent).not.toMatch(/\$|%/);
    await backToOverview();
    await openTab('Holdings');
    expect(container.textContent).not.toMatch(/\$|40\.5 ACME/);
    await openTab('Overview');
    await click('[aria-label="Show balances"]');
    expect(container.textContent).toContain('$33,574.38');
  });

  it('filters and sorts positions while keeping the category subtotal accurate', async () => {
    await renderApp();
    await click('.top-holdings .text-button');
    const savings = [...container.querySelectorAll<HTMLButtonElement>('.filter-chip')]
      .find((button) => button.textContent === 'Savings')!;
    await act(async () => savings.click());
    expect(container.querySelectorAll('.data-row')).toHaveLength(3);
    expect(container.querySelector('.data-row')?.textContent).toContain('Emergency fund');
    await select('Sort holdings', 'lowest');
    expect(container.querySelector('.data-row')?.textContent).toContain('Travel fund');
    expect(container.querySelector('.portfolio-summary')?.textContent).toContain('$10,740.00');
  });

  it('migrates older snapshots to a separate illiquid amount field', async () => {
    const portfolio = createPortfolio();
    const { illiquid_amount: _removed, ...legacySnapshot } = portfolio.snapshots[0];
    localStorage.setItem(
      'netnest.tracker.v1',
      JSON.stringify({ ...portfolio, schemaVersion: 2, snapshots: [legacySnapshot] }),
    );

    await renderApp();
    const persisted = JSON.parse(localStorage.getItem('netnest.tracker.v1') ?? '{}');
    expect(persisted.schemaVersion).toBe(4);
    expect(persisted.transactions).toEqual([]);
    expect(persisted.snapshots[0]).toMatchObject({
      amount: portfolio.snapshots[0].amount,
      illiquid_amount: 0,
    });
  });
});
