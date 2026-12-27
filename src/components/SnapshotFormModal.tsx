import { useEffect, useState } from 'react';
import { formatMoney, getSnapshotValue } from '../domain/calculations';
import { toLocalDateTime } from '../domain/dates';
import type { Snapshot, SnapshotDraft } from '../types';
import { AmountField, EditorModal, ValuePreview } from './EditorModal';

interface SnapshotFormModalProps {
  isOpen: boolean;
  snapshot: Snapshot | null;
  baseCurrency: string;
  includeIlliquid: boolean;
  hidden?: boolean;
  onDismiss: () => void;
  onSave: (draft: SnapshotDraft) => void;
  onDelete: (id: string) => void;
}

// Suppress floating-point noise from balance × rate without rounding stored values on a label edit.
const editableAmount = (value: number) => String(Number(value.toPrecision(14)));

export const SnapshotFormModal = ({
  isOpen,
  snapshot,
  baseCurrency,
  includeIlliquid,
  hidden,
  onDismiss,
  onSave,
  onDelete,
}: SnapshotFormModalProps) => {
  const [label, setLabel] = useState('');
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [illiquidAmount, setIlliquidAmount] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !snapshot) return;
    setLabel(snapshot.label ?? '');
    setDate(toLocalDateTime(snapshot.date));
    setAmount(editableAmount(snapshot.amount));
    setIlliquidAmount(editableAmount(snapshot.illiquid_amount));
    setError('');
  }, [isOpen, snapshot]);

  const parsedAmount = Number(amount);
  const parsedIlliquidAmount = Number(illiquidAmount);
  const preview = getSnapshotValue(
    {
      amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
      illiquid_amount: Number.isFinite(parsedIlliquidAmount) ? parsedIlliquidAmount : 0,
    },
    includeIlliquid,
  );

  const submit = () => {
    if (!snapshot) return false;
    const parsedDate = new Date(date);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Choose a valid date and time.');
      return false;
    }
    if (!amount.trim() || !Number.isFinite(parsedAmount)) {
      setError('Enter a valid amount excluding illiquid assets.');
      return false;
    }
    if (!illiquidAmount.trim() || !Number.isFinite(parsedIlliquidAmount)) {
      setError('Enter a valid illiquid amount.');
      return false;
    }
    onSave({
      date: date === toLocalDateTime(snapshot.date) ? snapshot.date : parsedDate.toISOString(),
      amount: amount === editableAmount(snapshot.amount) ? snapshot.amount : parsedAmount,
      illiquid_amount: illiquidAmount === editableAmount(snapshot.illiquid_amount)
        ? snapshot.illiquid_amount : parsedIlliquidAmount,
      label: label.trim() || undefined,
    });
    return true;
  };

  return (
    <EditorModal
      isOpen={isOpen}
      title="Edit snapshot"
      submitLabel="Save changes"
      error={error}
      onDismiss={onDismiss}
      onSubmit={submit}
      removal={snapshot ? {
        label: 'Delete snapshot',
        title: 'Delete this snapshot?',
        message: 'This checkpoint will be permanently removed.',
        onConfirm: () => onDelete(snapshot.id),
      } : undefined}
    >
      <label className="form-field">
        Label
        <input
          placeholder="Net worth snapshot"
          value={label}
          maxLength={80}
          onChange={(event) => setLabel(event.target.value)}
        />
      </label>
      <label className="form-field">
        Date and time
        <input type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <div className="field-pair snapshot-amounts">
        <AmountField label={`Excluding illiquid (${baseCurrency})`} value={amount} hidden={hidden} onChange={setAmount} />
        <AmountField label={`Illiquid amount (${baseCurrency})`} value={illiquidAmount} hidden={hidden} onChange={setIlliquidAmount} />
      </div>
      <ValuePreview
        label="Displayed net worth"
        value={formatMoney(preview, baseCurrency, { hidden, maximumFractionDigits: 2 })}
        caption={includeIlliquid ? 'Illiquid assets included' : 'Illiquid assets excluded'}
      />
    </EditorModal>
  );
};
