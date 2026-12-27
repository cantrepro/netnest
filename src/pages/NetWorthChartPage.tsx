import { IonContent, IonPage } from '@ionic/react';
import { ChevronDown, ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { NetWorthChart, type NetWorthChartPoint } from '../components/NetWorthChart';
import {
  formatChangePercent,
  formatMoney,
  formatSnapshotDate,
  getChange,
  getNetWorthBreakdown,
  getSnapshotValue,
} from '../domain/calculations';
import { useTracker } from '../state/TrackerContext';

type ChartMode = 'net-worth' | 'liquid' | 'illiquid';
type ChartRange = '3m' | '6m' | '1y' | 'all';

interface NetWorthChartPageProps {
  onBack: () => void;
}

const modeOptions: { id: ChartMode; label: string }[] = [
  { id: 'net-worth', label: 'Net worth' },
  { id: 'liquid', label: 'Excl. illiquid' },
  { id: 'illiquid', label: 'Illiquid' },
];

const rangeOptions: { id: ChartRange; label: string; months?: number }[] = [
  { id: '3m', label: '3M', months: 3 },
  { id: '6m', label: '6M', months: 6 },
  { id: '1y', label: '1Y', months: 12 },
  { id: 'all', label: 'All' },
];

const formatDetailedDate = (value: string): string =>
  new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));

export const NetWorthChartPage = ({ onBack }: NetWorthChartPageProps) => {
  const { state } = useTracker();
  const { snapshots, holdings, rates, settings } = state;
  const [mode, setMode] = useState<ChartMode>('net-worth');
  const [range, setRange] = useState<ChartRange>('all');
  const [byEntry, setByEntry] = useState(false);
  const [selectedId, setSelectedId] = useState('current-values');
  const [openedAt] = useState(() => new Date().toISOString());
  const currentBreakdown = useMemo(
    () => getNetWorthBreakdown(holdings, rates),
    [holdings, rates],
  );

  const allPoints = useMemo<NetWorthChartPoint[]>(() => {
    const toValue = (amount: number, illiquidAmount: number) => {
      if (mode === 'liquid') return amount;
      if (mode === 'illiquid') return illiquidAmount;
      return getSnapshotValue(
        { amount, illiquid_amount: illiquidAmount },
        settings.includeIlliquid,
      );
    };
    const historical = snapshots.map((snapshot) => ({
      id: snapshot.id,
      date: snapshot.date,
      value: toValue(snapshot.amount, snapshot.illiquid_amount),
      amount: snapshot.amount,
      illiquidAmount: snapshot.illiquid_amount,
      label: snapshot.label || 'Net worth snapshot',
    }));
    historical.push({
      id: 'current-values',
      date: openedAt,
      value: toValue(currentBreakdown.amount, currentBreakdown.illiquid_amount),
      amount: currentBreakdown.amount,
      illiquidAmount: currentBreakdown.illiquid_amount,
      label: 'Current values',
    });
    return historical.sort(
      (left, right) => new Date(left.date).getTime() - new Date(right.date).getTime(),
    );
  }, [
    snapshots,
    openedAt,
    currentBreakdown,
    mode,
    settings.includeIlliquid,
  ]);

  const points = useMemo(() => {
    const selectedRange = rangeOptions.find(({ id }) => id === range);
    if (!selectedRange?.months) return allPoints;
    const cutoff = new Date(openedAt);
    cutoff.setMonth(cutoff.getMonth() - selectedRange.months);
    const filtered = allPoints.filter(({ date }) => new Date(date).getTime() >= cutoff.getTime());
    return filtered.length ? filtered : [allPoints.at(-1)!];
  }, [allPoints, openedAt, range]);

  useEffect(() => {
    if (!points.some(({ id }) => id === selectedId)) {
      setSelectedId(points.at(-1)?.id ?? 'current-values');
    }
  }, [points, selectedId]);

  const selected = points.find(({ id }) => id === selectedId) ?? points.at(-1)!;
  const first = points[0];
  const last = points.at(-1)!;
  const change = getChange(last.value, points.length > 1 ? first.value : undefined);
  const highest = points.reduce((best, point) => point.value > best.value ? point : best, points[0]);
  const lowest = points.reduce((best, point) => point.value < best.value ? point : best, points[0]);
  const hidden = settings.privacyMode;
  const money = (value: number) => formatMoney(value, settings.baseCurrency, {
    hidden, compact: settings.compactNumbers, maximumFractionDigits: 2,
  });
  const index = points.indexOf(selected);
  const valueLabel = mode === 'net-worth'
    ? 'Net worth'
    : mode === 'liquid'
      ? 'Excluding illiquid'
      : 'Illiquid value';

  return (
    <IonPage>
      <IonContent className="app-content">
        <main className="page-shell net-worth-chart-shell">
          <AppHeader title="Net worth trend" onBack={onBack}>
            <div className="segmented chart-mode-picker" role="group" aria-label="Value to chart">
              {modeOptions.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  aria-pressed={mode === option.id}
                  onClick={() => setMode(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </AppHeader>
          <div className="chart-layout">
            <section className="surface detailed-chart-card" aria-labelledby="chart-card-title">
              <div className="section-heading">
                <h2 id="chart-card-title">Interactive chart</h2>
                {points.length > 2 && (
                  <label className="select-field">
                    {byEntry ? 'By entry' : 'By date'}
                    <ChevronDown />
                    <select
                      aria-label="Space chart points"
                      value={byEntry ? 'entry' : 'date'}
                      onChange={(event) => setByEntry(event.target.value === 'entry')}
                    >
                      <option value="date">By date</option>
                      <option value="entry">By entry</option>
                    </select>
                  </label>
                )}
                <div className="segmented chart-range-picker" role="group" aria-label="Chart time range">
                  {rangeOptions.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      aria-pressed={range === option.id}
                      onClick={() => setRange(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="chart-total">
                <strong>{money(last.value)}</strong>
                {change.hasComparison && !hidden && (
                  <span className={change.amount < 0 ? 'chart-change is-negative' : 'chart-change'}>
                    {change.amount > 0 && <TrendingUp />}
                    {change.amount < 0 && <TrendingDown />}
                    {formatChangePercent(change.percentage)}
                  </span>
                )}
              </div>
              <p className="chart-caption">
                {valueLabel} in {settings.baseCurrency}
                {mode === 'net-worth' && ` · Illiquid assets ${settings.includeIlliquid ? 'included' : 'excluded'}`}
              </p>
              <NetWorthChart
                points={points}
                byEntry={byEntry && points.length > 2}
                currency={settings.baseCurrency}
                valueLabel={valueLabel}
                hidden={hidden}
                selectedId={selected.id}
                onSelect={(point) => setSelectedId(point.id)}
              />
            </section>

            <div className="page-column">
              <section className="surface selected-chart-point">
                <div className="section-heading">
                  <h2>Selected point</h2>
                  <div className="point-controls">
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Previous point"
                      disabled={index === 0}
                      onClick={() => setSelectedId(points[index - 1].id)}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Next point"
                      disabled={index === points.length - 1}
                      onClick={() => setSelectedId(points[index + 1].id)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                </div>
                <div aria-live="polite">
                  <div className="selected-summary">
                    <strong>{selected.label}</strong>
                    <small>{formatDetailedDate(selected.date)}</small>
                    <strong>{money(selected.value)}</strong>
                  </div>
                  <div className="chart-stat">
                    <span>Excluding illiquid</span>
                    <strong>{money(selected.amount)}</strong>
                  </div>
                  <div className="chart-stat">
                    <span>Illiquid</span>
                    <strong>{money(selected.illiquidAmount)}</strong>
                  </div>
                </div>
              </section>

              <section className="surface range-stats" aria-label="Range statistics">
                <h2>Range summary</h2>
                <div className="chart-stat">
                  <span>Change</span>
                  <strong>{points.length > 1 ? money(last.value - first.value) : '—'}</strong>
                </div>
                <div className="chart-stat">
                  <span>Range high<small>{formatSnapshotDate(highest.date)}</small></span>
                  <strong>{money(highest.value)}</strong>
                </div>
                <div className="chart-stat">
                  <span>Range low<small>{formatSnapshotDate(lowest.date)}</small></span>
                  <strong>{money(lowest.value)}</strong>
                </div>
              </section>
            </div>
          </div>
        </main>
      </IonContent>
    </IonPage>
  );
};
