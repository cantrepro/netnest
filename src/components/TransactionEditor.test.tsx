/// <reference types="vitest/jsdom" />
import { act, type PropsWithChildren } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPortfolio } from '../../tests/fixtures/portfolio';
import { TrackerProvider } from '../state/TrackerContext';
import type { TrackerState } from '../types';
import { TransactionEditor, type TransactionTarget } from './TransactionEditor';

// Render the real form inline without the native overlay and its animation.
vi.mock('@ionic/react', () => ({
  IonModal: ({ children }: PropsWithChildren) => children,
  IonAlert: () => null,
}));

const key = 'netnest.tracker.v1';
const saved = (): TrackerState => JSON.parse(localStorage.getItem(key)!);

describe('transaction editor', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('localStorage', jsdom.window.localStorage);
    localStorage.clear();
    localStorage.setItem('netnest.tracker.v1', JSON.stringify(createPortfolio()));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const render = async (target: TransactionTarget = { type: 'transfer' }) => {
    await act(async () => root.render(
      <TrackerProvider>
        <TransactionEditor target={target} onDismiss={vi.fn()} onMessage={vi.fn()} />
      </TrackerProvider>,
    ));
  };

  const input = (label: string) => Array.from(container.querySelectorAll('label'))
    .find((item) => item.textContent === label)!.control as HTMLInputElement;
  const fill = async (label: string, value: string) => {
    const field = input(label);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const select = async (label: string, value: string) => {
    const field = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    await act(async () => {
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  const submit = () => container.querySelector('form')!.requestSubmit();

  it('guards both balances, reserves the fee with Max and posts only once', async () => {
    await render();
    await select('To holding', 'reserve');
    await fill('Amount (CAD)', '1200.5');
    await fill('Fee (CAD, optional)', '0.5');
    await act(async () => submit());
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Insufficient');
    expect(saved()).toEqual(createPortfolio());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Use full balance"]')!.click());
    expect(input('Amount (CAD)').value).toBe('1200');
    await act(async () => { submit(); submit(); });
    expect(saved().transactions).toHaveLength(1);
    expect(saved().holdings.slice(0, 2).map(({ balance }) => balance)).toEqual([0, 9200]);
  });

  it('estimates across currencies, accepts actual proceeds and respects Record only', async () => {
    await render();
    await select('To holding', 'checking');
    await fill('Amount (CAD)', '100');
    expect(input('Received (USD)').value).toBe('75');
    await fill('Received (USD)', '74.26');
    expect(container.textContent).toContain('1 CAD ≈ 0.7426 USD');
    await select('Status', 'recorded');
    await act(async () => submit());
    expect(saved().transactions[0]).toMatchObject({
      type: 'transfer', holdingId: 'everyday', amount: 100,
      toHoldingId: 'checking', toAmount: 74.26, status: 'recorded',
    });
    expect(saved().holdings).toEqual(createPortfolio().holdings);
  });

  it('schedules a future transfer without posting or generating extra occurrences', async () => {
    await render();
    await select('To holding', 'reserve');
    await fill('Amount (CAD)', '400');
    await fill('Date and time', '2099-01-31T08:00');
    await select('Repeat transaction', 'monthly');
    await act(async () => submit());
    expect(saved().transactions).toHaveLength(1);
    expect(saved().transactions[0]).toMatchObject({
      status: 'pending', repeat: { interval: 'monthly', day: 31 },
    });
    expect(saved().holdings).toEqual(createPortfolio().holdings);
  });

  it('masks both amounts, fees and implied prices on an existing private transfer', async () => {
    const state = createPortfolio();
    state.settings.privacyMode = true;
    const entry = {
      id: 'tx', date: '2025-05-01T12:00:00.000Z', type: 'transfer', status: 'recorded',
      holdingId: 'everyday', amount: 100, toHoldingId: 'checking', toAmount: 74.26,
      category: 'Savings', rate: 0.75, fee: 1.23,
    } as const;
    state.transactions.push(entry);
    localStorage.setItem(key, JSON.stringify(state));
    await render({ entry });
    expect(container.querySelectorAll('.masked-amount')).toHaveLength(3);
    expect(container.querySelector('input[type="number"]')).toBeNull();
    expect(container.textContent).not.toMatch(/100 CAD|74\.26|0\.7426|1\.23|1,200/);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Show Received (USD) to edit"]')!.click());
    await fill('Received (USD)', '74.25');
    await act(async () => submit());
    expect(saved().transactions).toEqual([{ ...entry, toAmount: 74.25 }]);
    expect(saved().holdings).toEqual(state.holdings);
  });
});
