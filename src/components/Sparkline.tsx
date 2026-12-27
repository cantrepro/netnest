import { useId } from 'react';

export const Sparkline = ({ values }: { values: number[] }) => {
  const fillId = useId();
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const spread = Math.max(...values) - min;
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * 100;
    const y = spread ? 38 - ((value - min) / spread) * 32 : 22;
    return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
  }).join(' ');

  return (
    <svg className="sparkline" viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.25" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${points} L 100 44 L 0 44 Z`} fill={`url(#${fillId})`} />
      <path d={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};
