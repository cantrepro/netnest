import { createInitialState } from '../../src/data/initialState';
import type { AssetRate, Holding, HoldingCategory, TrackerState } from '../../src/types';

// Fictional accounts and quotes for tests and documentation only.
const updatedAt = '2025-02-01T12:00:00.000Z';
const rate = (symbol: string, name: string, kind: AssetRate['kind'], price: number, color: string): AssetRate =>
  ({ symbol, name, kind, rate: price, color, updatedAt });
const holding = (id: string, name: string, symbol: string, balance: number, category: HoldingCategory): Holding =>
  ({ id, name, symbol, balance, category, updatedAt });

export const createPortfolio = (): TrackerState => ({
  ...createInitialState(),
  rates: [
    rate('USD', 'US Dollar', 'currency', 1, '#129877'),
    rate('CAD', 'Canadian Dollar', 'currency', 0.75, '#6696ef'),
    rate('EUR', 'Euro', 'currency', 1.1, '#a288ea'),
    rate('ACME', 'Acme Index', 'security', 250, '#129877'),
    rate('NOVA', 'Nova Growth', 'security', 125, '#ffb047'),
    rate('BOND', 'Income Bonds', 'security', 98, '#45b9c2'),
    rate('GROW', 'Growth Fund', 'security', 80, '#a288ea'),
    rate('TIDE', 'Tide Energy', 'security', 52, '#e07a5f'),
    rate('LEAF', 'Leaf Fund', 'security', 25, '#8c9b5e'),
  ],
  holdings: [
    holding('everyday', 'Everyday account', 'CAD', 1200.5, 'Banking'),
    holding('reserve', 'Emergency fund', 'CAD', 8000, 'Savings'),
    holding('index', 'Index fund', 'ACME', 40.5, 'Investments'),
    holding('growth', 'Retirement fund', 'NOVA', 30, 'Investments'),
    holding('cash', 'Wallet', 'CAD', 100, 'Cash'),
    holding('checking', 'Checking', 'USD', 2400, 'Banking'),
    holding('travel', 'Travel fund', 'EUR', 1400, 'Savings'),
    holding('future', 'House deposit', 'USD', 3200, 'Savings'),
    holding('income', 'Bond portfolio', 'BOND', 35, 'Investments'),
    holding('equity', 'Equity fund', 'GROW', 16, 'Investments'),
    holding('energy', 'Energy fund', 'TIDE', 12, 'Investments'),
    holding('green', 'Green fund', 'LEAF', 10, 'Investments'),
  ],
  snapshots: [
    { id: 'opening', date: updatedAt, amount: 33574.375, illiquid_amount: 0, label: 'Opening balance' },
  ],
});

// The December cash flow brings the last saved balance up to the live total.
export function createGalleryPortfolio(): TrackerState {
  const portfolio = createPortfolio();
  const cabin = 9600;
  portfolio.settings.includeIlliquid = true;
  portfolio.holdings = [
    holding('index', 'Global index', 'GROW', 267, 'Investments'),
    holding('future', 'Home deposit', 'USD', 15750, 'Savings'),
    holding('checking', 'Checking', 'USD', 11842.75, 'Banking'),
    holding('cabin', 'Cabin share', 'USD', cabin, 'Illiquid'),
    holding('growth', 'Retirement fund', 'NOVA', 68, 'Investments'),
    holding('reserve', 'Emergency fund', 'CAD', 8000, 'Savings'),
    holding('income', 'Bond portfolio', 'BOND', 66, 'Investments'),
    holding('travel', 'Travel fund', 'EUR', 3200, 'Savings'),
    holding('everyday', 'Everyday account', 'CAD', 1400, 'Banking'),
    holding('green', 'Green fund', 'LEAF', 32, 'Investments'),
    holding('cash', 'Travel cash', 'EUR', 1950, 'Cash'),
    holding('wallet', 'Wallet', 'USD', 500, 'Cash'),
  ];
  const values = [
    62780, 64450, 63850, 65540, 68870, 68120, 67450, 70240, 71260, 74120, 73750, 72700,
    74950, 76740, 75650, 77840, 81470, 80940, 79500, 80150, 83060, 85680, 84720,
  ];
  portfolio.snapshots = values.map((total, index) => ({
    id: `review-${index}`,
    date: new Date(Date.UTC(2026, Math.floor(index / 2), index % 2 ? 15 : 1, 8)).toISOString(),
    label: index % 2 ? 'Midmonth review' : 'Monthly review',
    amount: total - cabin, illiquid_amount: cabin,
  }));
  portfolio.transactions = [
    { id: 'rent', date: '2026-12-28T09:00:00.000Z', status: 'pending', type: 'expense',
      category: 'Housing', description: 'Apartment rent', amount: 1250, rate: 1, holdingId: 'checking',
      repeat: { interval: 'monthly', day: 28 } },
    { id: 'market', date: '2026-12-17T17:45:00.000Z', status: 'posted', type: 'expense',
      category: 'Groceries', description: 'Farmers market', amount: 134.25, rate: 1, holdingId: 'checking' },
    { id: 'save', date: '2026-12-16T12:10:00.000Z', status: 'posted', type: 'transfer',
      category: 'Savings', description: 'Holiday savings', amount: 660, rate: 1, holdingId: 'checking',
      toHoldingId: 'travel', toAmount: 600 },
    { id: 'pay', date: '2026-12-15T09:00:00.000Z', status: 'posted', type: 'income',
      category: 'Salary', description: 'Paycheck', amount: 3350, rate: 1, holdingId: 'checking' },
    { id: 'train', date: '2026-12-12T08:15:00.000Z', status: 'posted', type: 'expense',
      category: 'Transport', description: 'Rail pass', amount: 240, rate: 0.75, holdingId: 'everyday' },
    { id: 'chair', date: '2026-12-08T18:40:00.000Z', status: 'posted', type: 'expense',
      category: 'Shopping', description: 'Desk chair', amount: 625, rate: 1, holdingId: 'checking' },
    { id: 'freelance', date: '2026-12-05T11:30:00.000Z', status: 'posted', type: 'income',
      category: 'Freelance', description: 'Design project', amount: 1100, rate: 1, holdingId: 'checking' },
    { id: 'dental', date: '2026-12-02T14:15:00.000Z', status: 'posted', type: 'expense',
      category: 'Healthcare', description: 'Dental visit', amount: 410, rate: 1, holdingId: 'checking' },
    { id: 'trip', date: '2026-12-01T16:20:00.000Z', status: 'posted', type: 'expense',
      category: 'Travel', description: 'Weekend trip', amount: 285, rate: 1, holdingId: 'checking' },
    { id: 'previous', date: '2026-11-15T09:00:00.000Z', status: 'posted', type: 'income',
      category: 'Salary', description: 'Paycheck', amount: 3350, rate: 1, holdingId: 'checking' },
  ];
  return portfolio;
}
