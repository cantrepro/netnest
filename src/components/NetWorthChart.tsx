import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { formatMoney } from '../domain/calculations';

export interface NetWorthChartPoint {
  id: string;
  date: string;
  value: number;
  amount: number;
  illiquidAmount: number;
  label: string;
}

interface NetWorthChartProps {
  points: NetWorthChartPoint[];
  byEntry?: boolean;
  currency: string;
  valueLabel: string;
  hidden?: boolean;
  selectedId?: string;
  onSelect: (point: NetWorthChartPoint) => void;
}

const niceStep = (range: number, targetTicks = 5): number => {
  const rough = range / Math.max(1, targetTicks - 1);
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(rough, Number.EPSILON)));
  const residual = rough / magnitude;
  const multiplier = residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 5 ? 5 : 10;
  return multiplier * magnitude;
};

const getYScale = (values: number[]) => {
  let minimum = Math.min(...values);
  let maximum = Math.max(...values);
  if (maximum - minimum < Math.max(1e-9, Math.abs(minimum) * 1e-10)) {
    const padding = Math.max(Math.abs(minimum) * 0.08, 1);
    minimum -= padding;
    maximum += padding;
  } else {
    const padding = (maximum - minimum) * 0.08;
    minimum -= padding;
    maximum += padding;
  }
  const step = niceStep(maximum - minimum);
  const niceMinimum = Math.floor(minimum / step) * step;
  const niceMaximum = Math.ceil(maximum / step) * step;
  const ticks: number[] = [];
  for (let value = niceMinimum; value <= niceMaximum + step / 2; value += step) {
    ticks.push(Math.abs(value) < step / 1000 ? 0 : value);
  }
  return { minimum: niceMinimum, maximum: niceMaximum, ticks };
};

const formatAxisMoney = (value: number, currency: string, hidden?: boolean): string => {
  if (hidden) return '••••';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    return new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }
};

const getTimeLabels = (first: number, last: number, width: number) => {
  const duration = last - first;
  const sameDate = new Date(first).toDateString() === new Date(last).toDateString();
  const sameYear = new Date(first).getFullYear() === new Date(last).getFullYear();
  const format = new Intl.DateTimeFormat('en-US', sameDate ? {
    hour: 'numeric',
    minute: '2-digit',
    second: duration < 300_000 ? '2-digit' : undefined,
  } : {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : '2-digit',
  });
  const count = Math.max(2, Math.min(6, Math.floor(width / (sameDate || !sameYear ? 100 : 80))));
  const ticks = Array.from({ length: count }, (_, index) => {
    const ratio = index / (count - 1);
    return { ratio, label: format.format(first + duration * ratio) };
  });
  if (ticks[0].label === ticks.at(-1)!.label && sameDate) {
    return [{ ratio: 0.5, label: ticks[0].label }];
  }
  return ticks.filter(({ label }, index) =>
    index === 0 || index === count - 1 ||
    (label !== ticks[index - 1].label && label !== ticks.at(-1)!.label));
};

const getEntryLabels = (length: number, width: number) => {
  const count = Math.min(length, Math.max(2, Math.min(6, Math.floor(width / 88))));
  return Array.from({ length: count }, (_, i) => {
    const index = Math.round((i / (count - 1)) * (length - 1));
    return { ratio: index / (length - 1), label: `Entry ${index + 1}` };
  });
};

const formatTooltipDate = (value: string): string =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));

interface ChartCoordinate {
  x: number;
  y: number;
}

const coordinate = (value: number): string => String(Math.round(value * 100) / 100);

const getEndpointTangent = (
  interval: number,
  nextInterval: number,
  slope: number,
  nextSlope: number,
): number => {
  if (interval <= 0 || nextInterval <= 0) return 0;

  let tangent = ((2 * interval + nextInterval) * slope - interval * nextSlope)
    / (interval + nextInterval);
  if (Math.sign(tangent) !== Math.sign(slope)) return 0;
  if (
    Math.sign(slope) !== Math.sign(nextSlope)
    && Math.abs(tangent) > Math.abs(3 * slope)
  ) {
    tangent = 3 * slope;
  }
  return tangent;
};

/**
 * A shape-preserving cubic curve. Unlike a generic Bezier spline, it keeps each
 * segment inside the range of its endpoints, so financial values never appear
 * to overshoot between snapshots.
 */
export const createMonotonePath = (points: ChartCoordinate[]): string => {
  if (!points.length) return '';
  if (points.length === 1) return `M ${coordinate(points[0].x)} ${coordinate(points[0].y)}`;

  const intervals = points.slice(0, -1).map((point, index) =>
    points[index + 1].x - point.x);
  const slopes = intervals.map((interval, index) =>
    interval > 0 ? (points[index + 1].y - points[index].y) / interval : 0);
  const tangents = new Array<number>(points.length).fill(0);

  if (points.length === 2) {
    tangents[0] = slopes[0];
    tangents[1] = slopes[0];
  } else {
    tangents[0] = getEndpointTangent(intervals[0], intervals[1], slopes[0], slopes[1]);
    tangents[points.length - 1] = getEndpointTangent(
      intervals.at(-1)!,
      intervals.at(-2)!,
      slopes.at(-1)!,
      slopes.at(-2)!,
    );

    for (let index = 1; index < points.length - 1; index += 1) {
      const previousSlope = slopes[index - 1];
      const nextSlope = slopes[index];
      const previousInterval = intervals[index - 1];
      const nextInterval = intervals[index];

      if (
        previousInterval <= 0
        || nextInterval <= 0
        || previousSlope === 0
        || nextSlope === 0
        || Math.sign(previousSlope) !== Math.sign(nextSlope)
      ) {
        tangents[index] = 0;
        continue;
      }

      const firstWeight = 2 * nextInterval + previousInterval;
      const secondWeight = nextInterval + 2 * previousInterval;
      tangents[index] = (firstWeight + secondWeight)
        / (firstWeight / previousSlope + secondWeight / nextSlope);
    }
  }

  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index];
    const interval = intervals[index];
    if (interval <= 0) {
      return `${path} L ${coordinate(point.x)} ${coordinate(point.y)}`;
    }

    const controlOffset = interval / 3;
    return `${path} C ${coordinate(previous.x + controlOffset)} ${coordinate(previous.y + tangents[index] * controlOffset)}, ${coordinate(point.x - controlOffset)} ${coordinate(point.y - tangents[index + 1] * controlOffset)}, ${coordinate(point.x)} ${coordinate(point.y)}`;
  }, `M ${coordinate(points[0].x)} ${coordinate(points[0].y)}`);
};

export const NetWorthChart = ({
  points,
  byEntry = false,
  currency,
  valueLabel,
  hidden,
  selectedId,
  onSelect,
}: NetWorthChartProps) => {
  const gradientId = `net-worth-fill-${useId().replace(/:/g, '')}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 640, height: 380 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateSize = () => {
      const width = Math.max(248, Math.round(container.clientWidth));
      const height = width < 480 ? 260 : 365;
      setDimensions((current) =>
        current.width === width && current.height === height ? current : { width, height });
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [points.length > 0]);

  if (!points.length) return <div className="detailed-chart-empty">No chart data yet.</div>;

  const { width, height } = dimensions;
  const mobile = width < 480;
  const timestamps = points.map(({ date }) => new Date(date).getTime());
  const firstTime = Math.min(...timestamps);
  const lastTime = Math.max(...timestamps);
  const timeRange = lastTime - firstTime;
  const scale = getYScale(points.map(({ value }) => value));
  const compactLabels = scale.ticks.map((tick) => formatAxisMoney(tick, currency, hidden));
  // Keep nearby ticks distinct when a small change rounds to the same compact value.
  const labels = !hidden && new Set(compactLabels).size < scale.ticks.length
    ? scale.ticks.map((tick) => formatMoney(tick, currency, { maximumFractionDigits: 6 }))
    : compactLabels;
  const margin = {
    top: 20,
    right: 12,
    bottom: 38,
    left: Math.max(42, ...labels.map((label) => label.length * (mobile ? 6.5 : 7.2) + 12)),
  };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const valueRange = scale.maximum - scale.minimum || 1;
  const plotted = points.map((point, index) => ({
    ...point,
    x: timeRange && !byEntry
      ? margin.left + ((timestamps[index] - firstTime) / timeRange) * plotWidth
      : margin.left + (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth),
    y: margin.top + ((scale.maximum - point.value) / valueRange) * plotHeight,
  }));
  const matchedIndex = plotted.findIndex(({ id }) => id === selectedId);
  const selectedIndex = matchedIndex >= 0 ? matchedIndex : plotted.length - 1;
  const selected = plotted[selectedIndex];
  const linePath = createMonotonePath(plotted);
  const areaPath = `${linePath} L ${width - margin.right} ${height - margin.bottom} L ${margin.left} ${height - margin.bottom} Z`;
  const horizontalTicks = byEntry && points.length > 1
    ? getEntryLabels(points.length, plotWidth)
    : getTimeLabels(firstTime, lastTime, plotWidth);
  const selectedValue = formatMoney(selected.value, currency, { hidden, maximumFractionDigits: 2 });
  const selectedDate = formatTooltipDate(selected.date);
  const tooltipWidth = Math.min(width - 4, Math.max(mobile ? 164 : 186, selectedValue.length * 10 + 28));
  const tooltipX = Math.max(2, Math.min(selected.x - tooltipWidth / 2, width - tooltipWidth - 2));
  const tooltipY = selected.y > 90 ? selected.y - 82 : selected.y + 16;

  const selectAtClientX = (clientX: number, element: SVGSVGElement) => {
    const bounds = element.getBoundingClientRect();
    if (!bounds.width) return;
    const chartX = ((clientX - bounds.left) / bounds.width) * width;
    const closest = plotted.reduce((best, point) =>
      Math.abs(point.x - chartX) < Math.abs(best.x - chartX) ? point : best,
    );
    onSelect(closest);
  };

  const handlePointer = (event: PointerEvent<SVGSVGElement>) => {
    selectAtClientX(event.clientX, event.currentTarget);
  };

  const handleKeyboard = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1;
    const nextIndex = Math.max(0, Math.min(plotted.length - 1, selectedIndex + direction));
    onSelect(plotted[event.key === 'Home' ? 0 : event.key === 'End' ? plotted.length - 1 : nextIndex]);
  };

  return (
    <div className="detailed-chart-wrap" ref={containerRef}>
      <svg
        className="detailed-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="slider"
        aria-label={`${valueLabel} history`}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={selectedIndex + 1}
        aria-valuetext={`${selectedDate}, ${selectedValue}`}
        tabIndex={0}
        onPointerDown={handlePointer}
        onPointerMove={handlePointer}
        onKeyDown={handleKeyboard}
      >
        <title>{valueLabel} over time</title>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {scale.ticks.map((tick, index) => {
          const y = margin.top + ((scale.maximum - tick) / valueRange) * plotHeight;
          return (
            <g key={tick} className="chart-grid-tick">
              <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} />
              <text x={margin.left - 10} y={y + 4} textAnchor="end">{labels[index]}</text>
            </g>
          );
        })}

        {horizontalTicks.map(({ ratio, label }) => (
          <text
            key={ratio}
            x={margin.left + ratio * plotWidth}
            y={height - 10}
            textAnchor={ratio === 0 ? 'start' : ratio === 1 ? 'end' : 'middle'}
          >
            {label}
          </text>
        ))}

        {plotted.length > 1 && (
          <>
            <path d={areaPath} fill={`url(#${gradientId})`} />
            <path className="chart-line" d={linePath} />
          </>
        )}

        <g className="chart-selection" aria-hidden="true">
          <line
            className="chart-selection-guide"
            x1={selected.x}
            x2={selected.x}
            y1={margin.top}
            y2={height - margin.bottom}
          />
          <g className="chart-selection-marker" transform={`translate(${selected.x} ${selected.y})`}>
            <circle className="chart-selection-halo" r="11" />
            <circle className="chart-selection-core" r="5" />
          </g>
          <g className="chart-tooltip" transform={`translate(${tooltipX} ${tooltipY})`}>
            <rect width={tooltipWidth} height="64" rx="11" />
            <text className="chart-tooltip-label" x="14" y="23">{selectedDate}</text>
            <text className="chart-tooltip-value" x="14" y="46">{selectedValue}</text>
          </g>
        </g>
      </svg>
      <p className="chart-interaction-hint">
        {points.length === 1
          ? 'Save another snapshot to compare values in this range.'
          : 'Touch or hover across the chart, or use the arrow keys to inspect a value.'}
      </p>
    </div>
  );
};
