import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AssetKind, AssetRate, RateDraft } from '../types';
import { EditorModal } from './EditorModal';

const COLORS = ['#3f8f70', '#4c78a8', '#7b61a8', '#e07a5f', '#e9a23b', '#38a3a5', '#d16ba5'];

interface RateFormModalProps {
  isOpen: boolean;
  asset?: AssetRate | null;
  baseCurrency: string;
  canDelete?: boolean;
  deleteReason?: string;
  onDismiss: () => void;
  onSave: (draft: RateDraft) => boolean | void;
  onDelete?: (symbol: string) => void;
}

export const RateFormModal = ({
  isOpen, asset, baseCurrency, canDelete, deleteReason, onDismiss, onSave, onDelete,
}: RateFormModalProps) => {
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AssetKind>('currency');
  const [rate, setRate] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState('');
  const isBase = asset?.symbol === baseCurrency;
  const colors = asset?.color && !COLORS.includes(asset.color) ? [asset.color, ...COLORS] : COLORS;

  useEffect(() => {
    if (!isOpen) return;
    setSymbol(asset?.symbol ?? '');
    setName(asset?.name ?? '');
    setKind(asset?.kind ?? 'currency');
    setRate(asset ? String(asset.rate) : '');
    setColor(asset?.color ?? COLORS[0]);
    setError('');
  }, [isOpen, asset]);

  const submit = () => {
    const cleanSymbol = symbol.trim().toUpperCase();
    const parsedRate = Number(rate);
    if (!/^[A-Z0-9.-]{2,10}$/.test(cleanSymbol)) {
      setError('Use a 2–10 character symbol.');
      return false;
    }
    if (!name.trim()) {
      setError('Add a descriptive name.');
      return false;
    }
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setError('Rate must be greater than zero.');
      return false;
    }
    const saved = onSave({ symbol: cleanSymbol, name: name.trim(), kind, rate: parsedRate, color });
    if (saved === false) {
      setError('That symbol already exists.');
      return false;
    }
    return true;
  };

  return (
    <EditorModal
      isOpen={isOpen}
      title={asset ? `Edit ${asset.symbol}` : 'Add symbol'}
      submitLabel={asset ? 'Save rate' : 'Add symbol'}
      onDismiss={onDismiss}
      onSubmit={submit}
      error={error}
      removal={asset && onDelete && canDelete ? {
        label: 'Delete symbol',
        title: `Delete ${asset.symbol}?`,
        message: 'This symbol and its rate will be removed.',
        onConfirm: () => onDelete(asset.symbol),
      } : undefined}
    >
      <fieldset className="form-field">
        <legend>Type</legend>
        <div className="segmented type-picker">
          <button type="button" aria-pressed={kind === 'currency'} disabled={isBase} onClick={() => setKind('currency')}>
            Currency
          </button>
          <button type="button" aria-pressed={kind === 'security'} disabled={isBase} onClick={() => setKind('security')}>
            Investment
          </button>
        </div>
      </fieldset>
      <div className="field-pair symbol-name">
        <label className="form-field">
          Symbol
          <input
            value={symbol}
            readOnly={!!asset}
            maxLength={10}
            placeholder={kind === 'currency' ? 'GBP' : 'AAPL'}
            onChange={(event) => setSymbol(event.target.value.toUpperCase())}
          />
        </label>
        <label className="form-field">
          Name
          <input
            value={name}
            maxLength={80}
            placeholder={kind === 'currency' ? 'British Pound' : 'Apple Inc.'}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </div>

      <label className="form-field">
        Value of 1 {symbol || 'unit'} in {baseCurrency}
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={rate}
          readOnly={isBase}
          placeholder="1.00"
          onChange={(event) => setRate(event.target.value)}
        />
      </label>

      <fieldset className="form-field">
        <legend>Color</legend>
        <div className="color-picker">
          {colors.map((option) => (
            <button
              type="button"
              key={option}
              className="color-dot"
              style={{ backgroundColor: option }}
              aria-label={`Select color ${option}`}
              aria-pressed={color === option}
              onClick={() => setColor(option)}
            >
              {color === option && <Check />}
            </button>
          ))}
        </div>
      </fieldset>
      {deleteReason && (
        <p className="field-hint">
          {isBase ? 'The base currency always has a rate of 1 and cannot be deleted.'
            : `To delete this symbol, ${deleteReason.toLowerCase()}`}
        </p>
      )}
    </EditorModal>
  );
};
