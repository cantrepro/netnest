import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NetWorthChart,
  createMonotonePath,
  type NetWorthChartPoint,
} from './NetWorthChart';

const points: NetWorthChartPoint[] = [
  {
    id: 'one',
    date: '2026-01-01T00:00:00.000Z',
    value: 90000,
    amount: 80000,
    illiquidAmount: 10000,
    label: 'One',
  },
  {
    id: 'two',
    date: '2026-04-01T00:00:00.000Z',
    value: 100000,
    amount: 85000,
    illiquidAmount: 15000,
    label: 'Two',
  },
  {
    id: 'three',
    date: '2026-08-01T00:00:00.000Z',
    value: 120000,
    amount: 95000,
    illiquidAmount: 25000,
    label: 'Three',
  },
];

describe('detailed net worth chart', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => container.remove());

  it('draws a clean, shape-preserving curve without snapshot dots', async () => {
    const root = createRoot(container);
    await act(async () => root.render(
      <NetWorthChart
        points={points}
        currency="USD"
        valueLabel="Net worth"
        selectedId="three"
        onSelect={() => undefined}
      />,
    ));

    expect(container.querySelector('.chart-line')?.getAttribute('d')).toContain(' C ');
    expect(container.querySelectorAll('.chart-point')).toHaveLength(0);
    expect(container.querySelectorAll('.chart-selection-marker')).toHaveLength(1);

    await act(async () => root.unmount());
  });

  it('keeps monotone curve controls inside each segment value range', () => {
    const path = createMonotonePath([
      { x: 0, y: 90 },
      { x: 20, y: 60 },
      { x: 100, y: 40 },
      { x: 160, y: 10 },
    ]);
    const numbers = path.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    const yCoordinates = numbers.filter((_, index) => index % 2 === 1);

    expect(path.match(/ C /g)).toHaveLength(3);
    expect(Math.min(...yCoordinates)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...yCoordinates)).toBeLessThanOrEqual(90);
  });

  it('separates entries with identical timestamps without changing selected values', async () => {
    const root = createRoot(container);
    const clustered = [points[0], { ...points[1], date: points[0].date }, points[2]];
    const renderChart = async (byEntry: boolean) => {
      await act(async () => root.render(
        <NetWorthChart
          points={clustered}
          byEntry={byEntry}
          currency="USD"
          valueLabel="Net worth"
          selectedId="two"
          onSelect={() => undefined}
        />,
      ));
      return container.querySelector('.chart-selection-guide')?.getAttribute('x1');
    };

    const sharedPosition = await renderChart(false);
    const separatedPosition = await renderChart(true);
    expect(Number(separatedPosition)).toBeGreaterThan(Number(sharedPosition));
    expect(container.textContent).toContain('Entry 1');
    expect(container.textContent).toContain('Entry 3');
    expect(container.querySelector('.chart-tooltip-value')?.textContent).toBe('$100,000.00');
    expect(container.querySelector('[role="slider"]')?.getAttribute('aria-valuenow')).toBe('2');
    await act(async () => root.unmount());
  });

  it('selects values with pointer and keyboard interactions', async () => {
    const onSelect = vi.fn();
    const root = createRoot(container);
    await act(async () => root.render(
      <NetWorthChart
        points={points}
        currency="USD"
        valueLabel="Net worth"
        selectedId="two"
        onSelect={onSelect}
      />,
    ));
    const chart = container.querySelector<SVGSVGElement>('.detailed-chart');
    expect(chart).not.toBeNull();
    Object.defineProperty(chart!, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: 280,
        height: 330,
        left: 0,
        top: 0,
        right: 280,
        bottom: 330,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    await act(async () => {
      chart?.dispatchEvent(new MouseEvent('pointerdown', {
        bubbles: true,
        clientX: 275,
      }));
    });
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'three' }));

    for (const [key, id] of [
      ['ArrowLeft', 'one'], ['ArrowRight', 'three'], ['Home', 'one'], ['End', 'three'],
    ]) {
      onSelect.mockClear();
      await act(async () => {
        chart?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key }));
      });
      expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id }));
    }

    await act(async () => root.unmount());
  });
});
