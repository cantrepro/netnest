import { Decimal } from 'decimal.js';
import { ArrowDownUp, ArrowRight, ChevronDown, CopyPlus, NotebookPen, Repeat2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatMoney, formatSnapshotDate, isIncludedInNetWorth } from '../domain/calculations';
import { toLocalDateTime } from '../domain/dates';
import { convertedAmount, nextTransactionDate, planTransaction, repeatIntervals } from '../domain/transactions';
import { useTracker } from '../state/TrackerContext';
import type { AssetRate, Holding, RepeatInterval, Transaction, TransactionDraft, TransactionStatus, TransactionType } from '../types';
import { AmountField, EditorModal } from './EditorModal';
import { transactionTypes, units } from './TransactionRow';

const categories = {
  income: ['Income', 'Salary', 'Freelance', 'Interest', 'Dividends', 'Rent', 'Gift', 'Refund', 'Other income'],
  expense: ['Expense', 'Groceries', 'Dining', 'Shopping', 'Transport', 'Housing', 'Bills & utilities',
    'Healthcare', 'Entertainment', 'Education', 'Travel', 'Subscriptions', 'Taxes', 'Fees', 'Other expense'],
  transfer: ['Transfer', 'Savings', 'Currency exchange', 'Buy investment', 'Sell investment', 'Debt payment', 'Other transfer'],
};

export interface TransactionTarget {
  entry?: Transaction;
  type?: TransactionType;
  holdingId?: string;
  status?: TransactionStatus;
}

interface TransactionEditorProps {
  target: TransactionTarget;
  onDismiss: () => void;
  onMessage: (message: string, draft?: TransactionDraft) => void;
}

const HoldingSelect = ({ label, value, holdings, onChange }: {
  label: string;
  value: string;
  holdings: Holding[];
  onChange: (id: string) => void;
}) => (
  <label className="form-field">
    {label}
    <span className="form-select">
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>Choose a holding</option>
        {holdings.map((holding) => (
          <option key={holding.id} value={holding.id}>
            {holding.name} · {holding.symbol}{holding.category === 'Liabilities' ? ' (debt)' : ''}
          </option>
        ))}
      </select>
      <ChevronDown />
    </span>
  </label>
);

const now = () => toLocalDateTime(new Date().toISOString());

const exchangeQuote = (from: AssetRate, to: AssetRate, sent: number, received: number) => {
  if (!(sent > 0 && received > 0)) return '';
  // When buying shares, show price per share instead of shares per currency unit.
  const buying = from.kind === 'currency' && to.kind === 'security';
  const price = new Decimal(buying ? sent : received).dividedBy(buying ? received : sent)
    .toSignificantDigits(8).toNumber();
  if (!Number.isFinite(price) || price <= 0) return '';
  return `1 ${buying ? to.symbol : from.symbol} ≈ ${units(price, buying ? from.symbol : to.symbol, false)}`;
};

export const TransactionEditor = ({ target, onDismiss, onMessage }: TransactionEditorProps) => {
  const { state, addTransaction, updateTransaction, removeTransaction } = useTracker();
  const { holdings, rates, settings, transactions } = state;
  const { privacyMode: hidden, baseCurrency } = settings;
  const [editing, setEditing] = useState(target.entry);
  const [type, setType] = useState<TransactionType>(editing?.type ?? target.type ?? 'expense');
  const [status, setStatus] = useState<TransactionStatus>(editing?.status ?? target.status ?? 'posted');
  const [date, setDate] = useState(() => editing ? toLocalDateTime(editing.date) : now());
  const [repeat, setRepeat] = useState<RepeatInterval | ''>(editing?.repeat?.interval ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [category, setCategory] = useState(editing?.category ?? categories[type][0]);
  const [custom, setCustom] = useState('');
  const [note, setNote] = useState(editing?.note ?? '');
  const [showNote, setShowNote] = useState(!!editing?.note);
  const [holdingId, setHoldingId] = useState(editing?.holdingId ?? target.holdingId ?? holdings[0]?.id ?? '');
  const [toHoldingId, setToHoldingId] = useState(editing?.toHoldingId ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [received, setReceived] = useState<string | null>(editing?.toAmount?.toString() ?? null);
  const [fee, setFee] = useState(editing?.fee?.toString() ?? '');
  const [attempted, setAttempted] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const transfer = type === 'transfer';
  const from = holdings.find(({ id }) => id === holdingId);
  const to = transfer ? holdings.find(({ id }) => id === toHoldingId) : undefined;
  const fromRate = rates.find(({ symbol }) => symbol === from?.symbol);
  const toRate = rates.find(({ symbol }) => symbol === to?.symbol);
  const exchange = fromRate && toRate && fromRate.symbol !== toRate.symbol;
  const estimate = exchange ? convertedAmount(Number(amount), fromRate, toRate) : 0;
  const receivedText = received ?? (estimate > 0 ? String(estimate) : '');
  const quote = exchange && !hidden && exchangeQuote(fromRate, toRate, Number(amount), Number(receivedText));
  const options = useMemo(() => new Set([...categories[type], ...transactions.filter((item) => item.type === type)
    .map((item) => item.category)]), [transactions, type]);
  const parsedDate = new Date(date);
  const canRepeat = status !== 'recorded' && (!editing || editing.status === 'pending' || status === 'pending');
  const scheduledDay = editing?.repeat && editing.repeat.interval === repeat &&
    date.slice(0, 10) === toLocalDateTime(editing.date).slice(0, 10)
    ? editing.repeat.day : parsedDate.getDate();
  const draft: TransactionDraft = {
    type,
    status,
    date: editing && date === toLocalDateTime(editing.date) ? editing.date
      : Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : '',
    category: category || custom.trim(),
    description: description.trim() || undefined,
    note: note.trim() || undefined,
    repeat: canRepeat && repeat ? { interval: repeat, day: scheduledDay } : undefined,
    holdingId,
    amount: Number(amount),
    ...(transfer && {
      toHoldingId,
      toAmount: Number(exchange ? receivedText : amount),
      fee: fee ? Number(fee) : undefined,
    }),
  };
  const plan = planTransaction(state, draft, editing?.id);
  const deletion = useMemo(() => editing ? planTransaction(state, null, editing.id) : null, [state, editing]);
  const available = deletion?.balances?.get(holdingId) ?? from?.balance ?? 0;
  const max = new Decimal(available).minus(draft.fee ?? 0);
  const useFullBalance = from?.category !== 'Liabilities' && max.greaterThan(0) && !deletion?.error
    ? () => { setAmount(max.toString()); setReceived(null); } : undefined;
  const involved = new Set([holdingId, to?.id, ...(plan.balances?.keys() ?? [])]);
  const preview = [...involved].map((id) => holdings.find((holding) => holding.id === id))
    .filter((holding): holding is Holding => !!holding);
  const excluded = preview.some((holding) => !isIncludedInNetWorth(holding, settings.includeIlliquid));

  const exactAmounts = [amount, transfer && fee, exchange && receivedText].every(
    (value) => !value || (Number.isFinite(Number(value)) && new Decimal(value).equals(Number(value))),
  );
  const validation = !exactAmounts ? 'Use fewer digits so the amount can be saved exactly.'
    : status !== 'pending' && parsedDate.getTime() > Date.now() ? 'Choose a past date or save this as pending.'
    : plan.error;
  const submit = () => {
    setAttempted(true);
    setDeleteError('');
    if (validation) return false;
    if (editing) updateTransaction(editing.id, draft);
    else addTransaction(draft);
    onMessage(draft.repeat && status === 'posted' ? 'Posted and scheduled the next entry'
      : editing ? 'Transaction updated' : status === 'pending' ? 'Pending transaction saved'
      : status === 'recorded' ? 'History updated' : transfer ? 'Transfer saved' : 'Transaction added', draft);
    return true;
  };

  const changeType = (next: TransactionType) => {
    if (type === next) return;
    setType(next);
    setCategory(categories[next][0]);
    setCustom('');
    setAttempted(false);
    setDeleteError('');
  };

  const swap = () => {
    setHoldingId(toHoldingId);
    setToHoldingId(holdingId);
    if (exchange) {
      setAmount(receivedText);
      setReceived(amount);
    }
    if (exchange) setFee('');
    setAttempted(false);
    setDeleteError('');
  };

  return (
    <EditorModal
      isOpen
      className="transaction-modal"
      title={editing ? 'Edit transaction' : 'Add transaction'}
      headerAction={editing && (
        <button type="button" className="text-button duplicate-transaction" aria-label="Duplicate transaction"
          onClick={() => {
            setEditing(undefined);
            setDate(now());
            setRepeat('');
            setAttempted(false);
            setDeleteError('');
          }}>
          <CopyPlus /> <span>Duplicate</span>
        </button>
      )}
      submitLabel={editing ? 'Save changes' : status === 'pending' ? 'Save pending' :
        transfer ? 'Save transfer' : 'Add transaction'}
      error={deleteError || (attempted && validation) || ''}
      onDismiss={onDismiss}
      onSubmit={submit}
      removal={editing ? {
        label: 'Delete transaction',
        title: 'Delete this transaction?',
        message: editing.status !== 'posted' ? 'This entry will be removed. Holding balances will stay the same.'
          : editing.type === 'transfer' ? 'This will reverse the transfer and any fee on both holdings. Saved snapshots will stay intact.'
          : 'This will reverse the change to your holding. Saved snapshots will stay intact.',
        onConfirm: () => {
          if (deletion?.error) {
            setDeleteError(`Cannot reverse this entry. ${deletion.error}`);
            return false;
          }
          removeTransaction(editing.id);
          onMessage('Transaction deleted');
        },
      } : undefined}
    >
      <div className="segmented type-picker transaction-types" role="group" aria-label="Transaction type">
        {(Object.keys(transactionTypes) as TransactionType[]).map((key) => {
          const { label, icon: Icon } = transactionTypes[key];
          return (
            <button type="button" key={key} aria-pressed={type === key} onClick={() => changeType(key)}>
              <Icon />{label}
            </button>
          );
        })}
      </div>

      <div className={transfer ? 'transfer-endpoints' : 'field-pair holding-amount'}>
        <HoldingSelect label={transfer ? 'From holding' : 'Holding'} value={holdingId} holdings={holdings}
          onChange={(id) => {
            if (transfer && id === toHoldingId) {
              swap();
              return;
            }
            if (holdings.find((item) => item.id === id)?.symbol !== from?.symbol) {
              setReceived(null);
              setFee('');
            }
            setHoldingId(id);
            if (id === toHoldingId) setToHoldingId(holdingId);
          }} />
        {transfer ? (
          <>
            <button type="button" className="icon-button swap-holdings" disabled={!to}
              aria-label="Swap holdings" onClick={swap}><ArrowDownUp /></button>
            <HoldingSelect label="To holding" value={toHoldingId}
              holdings={holdings.filter(({ id }) => id !== holdingId)}
              onChange={(id) => {
                if (holdings.find((item) => item.id === id)?.symbol !== to?.symbol) setReceived(null);
                setToHoldingId(id);
              }} />
          </>
        ) : (
          <AmountField label={`Amount (${from?.symbol ?? ''})`} value={amount} hidden={hidden}
            onMax={type === 'expense' ? useFullBalance : undefined}
            onChange={(value) => { setAmount(value); setReceived(null); }} />
        )}
      </div>

      {transfer && holdings.length < 2 && (
        <p className="field-hint">Add a second holding in Holdings to make a transfer.</p>
      )}
      {transfer && (
        <>
          <div className="field-pair">
            <AmountField label={`Amount (${from?.symbol ?? ''})`} hidden={hidden} value={amount} onMax={useFullBalance}
              onChange={(value) => { setAmount(value); setReceived(null); }} />
            {exchange
              ? <AmountField label={`Received (${toRate.symbol})`} value={receivedText} hidden={hidden} onChange={setReceived} />
              : <AmountField label={`Fee (${from?.symbol ?? ''}, optional)`} value={fee} hidden={hidden} onChange={setFee} />}
          </div>
          {exchange && (
            <div className="field-pair exchange-options">
              <p className="field-hint">
                {quote && <strong>{quote}</strong>}
                {received === null ? 'Estimated at current rates. Edit the amount received if needed.' : (
                  <button type="button" className="text-button" onClick={() => setReceived(null)}>Use current rate</button>
                )}
              </p>
              <AmountField label={`Fee (${fromRate.symbol}, optional)`} value={fee} hidden={hidden} onChange={setFee} />
            </div>
          )}
        </>
      )}

      <div className="field-pair transaction-details">
        <label className="form-field">
          <span>Description <small>(optional)</small></span>
          <input value={description} maxLength={100}
            placeholder={transfer ? 'e.g. Savings' : type === 'income' ? 'e.g. Paycheck' : 'e.g. Groceries'}
            onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label className="form-field">
          Category
          <span className="form-select">
            <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
              {[...options].map((item) => <option key={item} value={item}>{item}</option>)}
              <option value="">Custom category…</option>
            </select>
            <ChevronDown />
          </span>
        </label>
      </div>
      {!category && (
        <label className="form-field">
          Custom category
          <input value={custom} maxLength={48} onChange={(event) => setCustom(event.target.value)} />
        </label>
      )}

      <div className="field-pair transaction-timing">
        <label className="form-field">
          Date and time
          <input type="datetime-local" value={date} onChange={(event) => {
            setDate(event.target.value);
            if (new Date(event.target.value).getTime() > Date.now()) setStatus('pending');
          }} />
        </label>
        <label className="form-field">
          Status
          <span className="form-select">
            <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value as TransactionStatus)}>
              <option value="posted">Posted</option>
              <option value="pending">Pending</option>
              <option value="recorded">Record only</option>
            </select>
            <ChevronDown />
          </span>
        </label>
      </div>
      {showNote && (
        <label className="form-field">
          Note
          <input placeholder="Add a note" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
      )}
      {(!showNote || canRepeat) && (
        <div className="transaction-extras">
          {!showNote && <button type="button" className="text-button" onClick={() => setShowNote(true)}>
            <NotebookPen /> Add a note
          </button>}
          {canRepeat && (
            <label className="select-field">
              <Repeat2 /><span>{repeat ? repeatIntervals[repeat] : 'Repeat'}</span><ChevronDown />
              <select aria-label="Repeat transaction" value={repeat}
                onChange={(event) => setRepeat(event.target.value as RepeatInterval | '')}>
                <option value="">Does not repeat</option>
                {Object.entries(repeatIntervals).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      <div className="balance-preview" aria-live="polite">
        <div className="balance-preview-title">
          <strong>{plan.balances?.size ? 'Balances after saving' : 'Current balances'}</strong>
          {plan.rate && from?.symbol !== baseCurrency && (
            <span>{transactionTypes[type].label} · {formatMoney(draft.amount * plan.rate, baseCurrency, { hidden, maximumFractionDigits: 2 })}</span>
          )}
        </div>
        {preview.map((holding) => {
          const balance = plan.balances?.get(holding.id);
          return (
            <div key={holding.id} className="balance-preview-row">
              <span>{holding.name}{holding.category === 'Liabilities' ? ' (owed)' : ''}</span>
              <span>
                {balance !== undefined && balance !== holding.balance ? (
                  <>{units(holding.balance, holding.symbol, hidden)}<ArrowRight /><strong>{units(balance, holding.symbol, hidden)}</strong></>
                ) : units(holding.balance, holding.symbol, hidden)}
              </span>
            </div>
          );
        })}
        {status !== 'posted' && <small>
          {editing?.status === 'posted' && 'Saving reverses the original balance changes. '}
          {status === 'pending' ? 'Pending entries stay out of balances and cash flow until you mark them posted.'
            : 'Record only counts in cash flow. Use it when balances already include this transaction.'}
        </small>}
        {status === 'posted' && transfer && Number(fee) > 0 && <small>The fee is charged to the source holding in addition to the amount.</small>}
        {draft.repeat && draft.date && !plan.error && <small>
          Posting creates a separate pending entry for {formatSnapshotDate(nextTransactionDate(draft.date, draft.repeat))}.
        </small>}
        {excluded && <small>Illiquid holdings are currently excluded from net worth.</small>}
      </div>
    </EditorModal>
  );
};
