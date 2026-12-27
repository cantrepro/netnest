import { Decimal } from 'decimal.js';
import type { Holding, Transaction } from '../types';

const cell = (value: string | number | undefined) => {
  if (value === undefined) return '';
  if (typeof value === 'number') return String(value);
  // Protect spreadsheet users from formulas in free-form names, notes and categories.
  const text = /^\s*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
};

export const transactionCsv = (entries: Transaction[], holdings: Map<string, Holding>, base: string) => {
  const rows = entries.map((entry) => {
    const source = holdings.get(entry.holdingId)!;
    const destination = entry.toHoldingId ? holdings.get(entry.toHoldingId) : undefined;
    return [
      entry.date, entry.type, entry.status, entry.description, entry.category,
      source.name, source.symbol, entry.amount, destination?.name, destination?.symbol,
      entry.toAmount, entry.fee, base, entry.rate,
      new Decimal(entry.amount).times(entry.rate).toNumber(),
      new Decimal(entry.fee ?? 0).times(entry.rate).toNumber(), entry.note, entry.repeat?.interval, entry.id,
    ].map(cell).join(',');
  });
  const header = [
    'Date (UTC)', 'Type', 'Status', 'Description', 'Category', 'Holding', 'Symbol', 'Amount',
    'To holding', 'To symbol', 'Received', 'Fee (source units)', 'Base currency', 'Rate to base',
    'Amount in base', 'Fee in base', 'Note', 'Repeat', 'ID',
  ];
  return '\uFEFF' + [header.join(','), ...rows].join('\r\n') + '\r\n';
};
