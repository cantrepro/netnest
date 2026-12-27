import { involvesHolding } from '../domain/transactions';
import { useTracker } from '../state/TrackerContext';
import type { Holding } from '../types';
import { HoldingFormModal } from './HoldingFormModal';

export type HoldingTarget = Holding | 'new' | null;

interface HoldingEditorProps {
  target: HoldingTarget;
  onDismiss: () => void;
  onMessage: (message: string) => void;
  onViewTransactions: (id: string) => void;
}

export const HoldingEditor = ({ target, onDismiss, onMessage, onViewTransactions }: HoldingEditorProps) => {
  const { state, addHolding, updateHolding, removeHolding } = useTracker();
  const editing = target === 'new' ? null : target;

  return (
    <HoldingFormModal
      isOpen={Boolean(target)}
      holding={editing}
      transactionCount={editing ? state.transactions.filter((entry) => involvesHolding(entry, editing.id)).length : 0}
      onViewTransactions={onViewTransactions}
      rates={state.rates}
      baseCurrency={state.settings.baseCurrency}
      hidden={state.settings.privacyMode}
      onDismiss={onDismiss}
      onSave={(draft) => {
        if (editing) updateHolding(editing.id, draft);
        else addHolding(draft);
        onMessage(editing ? 'Holding updated' : 'Holding added');
      }}
      onDelete={(id) => {
        removeHolding(id);
        onMessage('Holding deleted');
      }}
    />
  );
};
