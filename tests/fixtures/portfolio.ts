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
