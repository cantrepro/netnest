import { ArrowRight, ChevronDown, ReceiptText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CATEGORY_COLORS, formatMoney, formatQuantity } from '../domain/calculations';
import type { AssetRate, Holding, HoldingCategory, HoldingDraft } from '../types';
import { HOLDING_CATEGORIES } from '../types';
import { AmountField, EditorModal, ValuePreview } from './EditorModal';

interface HoldingFormModalProps {
  isOpen: boolean;
  holding?: Holding | null;
  transactionCount: number;
  onViewTransactions: (id: string) => void;
  rates: AssetRate[];
  baseCurrency: string;
  hidden?: boolean;
  onDismiss: () => void;
  onSave: (draft: HoldingDraft) => void;
  onDelete?: (id: string) => void;
}

export const HoldingFormModal = ({
  isOpen, holding, rates, baseCurrency, hidden, onDismiss, onSave, onDelete, transactionCount, onViewTransactions,
}: HoldingFormModalProps) => {
  const [openTransactions, setOpenTransactions] = useState(false);
  const linked = transactionCount > 0;
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState(baseCurrency);
  const [balance, setBalance] = useState('');
  const [category, setCategory] = useState<HoldingCategory>('Banking');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName(holding?.name ?? '');
    setSymbol(holding?.symbol ?? baseCurrency);
    setBalance(holding ? String(holding.balance) : '');
    setCategory(holding?.category ?? 'Banking');
    setNote(holding?.note ?? '');
    setError('');
  }, [isOpen, holding, baseCurrency]);

  const parsedBalance = Number(balance);
  const selectedRate = rates.find((rate) => rate.symbol === symbol);
  const grossPreview = Number.isFinite(parsedBalance) ? parsedBalance * (selectedRate?.rate ?? 0) : 0;
  const preview = category === 'Liabilities' ? -Math.abs(grossPreview) : grossPreview;
  const balanceLabel = category === 'Liabilities' ? 'Amount owed'
    : selectedRate?.kind === 'security' ? 'Units or shares' : 'Balance';

  const submit = () => {
    if (!name.trim()) {
      setError('Give this holding a name.');
      return false;
    }
    if (!symbol || !selectedRate) {
      setError('Choose an asset or currency.');
      return false;
    }
    if (!balance.trim() || !Number.isFinite(parsedBalance) || parsedBalance < 0 || !Number.isFinite(preview)) {
      setError('Enter a balance of zero or more.');
      return false;
    }
    onSave({ name: name.trim(), symbol, balance: parsedBalance, category, note: note.trim() || undefined });
    return true;
  };

  return (
    <EditorModal
      isOpen={isOpen && !openTransactions}
      title={holding ? 'Edit holding' : 'Add holding'}
      submitLabel={holding ? 'Save changes' : 'Add holding'}
      error={error}
      onDismiss={() => {
        if (openTransactions && holding) onViewTransactions(holding.id);
        setOpenTransactions(false);
        onDismiss();
      }}
      onSubmit={submit}
      removal={holding && onDelete && !linked ? {
        label: 'Delete holding',
        title: 'Delete this holding?',
        message: 'This removes the holding from your portfolio. Saved snapshots will stay intact.',
        onConfirm: () => onDelete(holding.id),
      } : undefined}
    >
      <label className="form-field">
        Account or holding name
        <input
          placeholder="e.g. Emergency fund"
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="field-pair holding-amount">
        <label className="form-field">
          Asset or currency
          <span className="form-select">
            <select value={symbol} disabled={linked} onChange={(event) => setSymbol(event.target.value)}>
              {rates.map((rate) => (
                <option key={rate.symbol} value={rate.symbol}>
                  {rate.symbol} · {rate.name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
        </label>
        <AmountField label={balanceLabel} hidden={hidden} value={balance} onChange={setBalance} />
      </div>
      <fieldset className="form-field">
        <legend>Category</legend>
        <div className="choice-grid">
          {HOLDING_CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              className="choice-pill"
              disabled={linked && (item === 'Liabilities') !== (holding?.category === 'Liabilities')}
              aria-pressed={category === item}
              onClick={() => setCategory(item)}
            >
              <span className="legend-dot" style={{ backgroundColor: CATEGORY_COLORS[item] }} />
              {item}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="form-field">
        <span>Note <small>(optional)</small></span>
        <input
          placeholder="Add a note about this holding"
          value={note}
          maxLength={120}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <ValuePreview
        label={`Value in ${baseCurrency}`}
        value={formatMoney(preview, baseCurrency, { hidden, maximumFractionDigits: 2 })}
        caption={hidden ? 'Balance hidden' :
          `${formatQuantity(parsedBalance || 0)} ${symbol} × ${formatMoney(selectedRate?.rate ?? 0, baseCurrency, { maximumFractionDigits: 8 })}`}
      />
      {category === 'Illiquid' && <p className="field-hint">You can include illiquid assets in net worth from Settings.</p>}
      {holding && (
        <div className="holding-transactions">
          <button type="button" className="text-button" onClick={() => setOpenTransactions(true)}>
            <ReceiptText /> View transactions ({transactionCount}) <ArrowRight />
          </button>
          {linked && <p className="field-hint">
            Reassign or remove linked transactions before deleting this holding, changing its symbol, or switching to or from Liabilities.
          </p>}
        </div>
      )}
    </EditorModal>
  );
};
