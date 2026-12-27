import { useState } from 'react';
import { formatMoney, type AllocationSlice } from '../domain/calculations';

interface AllocationDonutProps {
  slices: AllocationSlice[];
  currency: string;
  count: number;
  hidden: boolean;
  compact: boolean;
}

const radius = 82;
const circumference = 2 * Math.PI * radius;

export const AllocationDonut = ({ slices, count, currency, compact, hidden }: AllocationDonutProps) => {
  const [active, setActive] = useState<string | null>(null);
  const selected = slices.find(({ key }) => key === active);
  const visible = hidden ? [] : slices.filter(({ percentage }) => percentage > 0);
  let offset = 0;

  return (
    <div className="allocation-body">
      <div
        className="allocation-donut"
        aria-hidden="true"
        onPointerLeave={() => setActive(null)}
      >
        <svg viewBox="0 0 200 200" fill="none" strokeWidth="29">
          {!visible.length && <circle cx="100" cy="100" r={radius} stroke="var(--surface-soft)" />}
          {visible.map(({ key, percentage, color }) => {
            const length = (percentage / 100) * circumference;
            const gap = visible.length > 1 ? Math.min(length / 4, 3.2) : 0;
            const start = offset + gap / 2;
            offset += length;
            return (
              <circle
                key={key}
                r={radius}
                cx="100"
                cy="100"
                stroke={color}
                strokeDasharray={`${length - gap} ${circumference}`}
                strokeDashoffset={-start}
                transform="rotate(-90 100 100)"
                className={selected && selected.key !== key ? 'is-muted' : undefined}
                onPointerEnter={() => setActive(key)}
                onPointerDown={() => setActive(key)}
              />
            );
          })}
        </svg>
        <div className="donut-center">
          <strong>{selected && !hidden ? `${selected.percentage.toFixed(1)}%` : count}</strong>
          <span>{selected && !hidden ? selected.label : count === 1 ? 'Holding' : 'Holdings'}</span>
        </div>
      </div>
      <div className="allocation-legend" onPointerLeave={() => setActive(null)}>
        {slices.map(({ key, color, label, percentage, value }) => (
          <button
            type="button"
            className="legend-row"
            key={key}
            onPointerEnter={() => setActive(key)}
            onFocus={() => setActive(key)}
            onBlur={() => setActive(null)}
            onClick={() => setActive(key)}
            disabled={hidden}
          >
            <span className="legend-dot" style={{ backgroundColor: color }} />
            <span>
              <strong>{label}</strong>
              <small>{formatMoney(value, currency, { compact, hidden, maximumFractionDigits: 2 })}</small>
            </span>
            <strong>{hidden ? '•••' : `${percentage.toFixed(1)}%`}</strong>
          </button>
        ))}
      </div>
    </div>
  );
};
