import {
  Banknote,
  ChartCandlestick,
  ChartNoAxesCombined,
  CreditCard,
  House,
  Landmark,
  PiggyBank,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { CATEGORY_COLORS } from '../domain/calculations';
import type { AssetRate, HoldingCategory } from '../types';
import { CurrencyFlag } from './AppHeader';

const categoryIcons = {
  Banking: Landmark,
  Savings: PiggyBank,
  Investments: ChartNoAxesCombined,
  Cash: Banknote,
  Illiquid: House,
  Liabilities: CreditCard,
  Other: Wallet,
} satisfies Record<HoldingCategory, LucideIcon>;

export const CategoryMark = ({ category }: { category: HoldingCategory }) => {
  const Icon = categoryIcons[category];
  return (
    <span
      className="asset-mark"
      style={{ '--mark-color': CATEGORY_COLORS[category] } as CSSProperties}
      aria-hidden="true"
    >
      <Icon />
    </span>
  );
};

export const AssetMark = ({ asset }: { asset: AssetRate }) => (
  <span
    className="asset-mark asset-symbol"
    style={{ '--mark-color': asset.color } as CSSProperties}
    aria-hidden="true"
  >
    {asset.kind === 'currency' ? <CurrencyFlag symbol={asset.symbol} /> : <ChartCandlestick />}
  </span>
);
