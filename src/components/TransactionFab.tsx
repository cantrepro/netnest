import { IonFab, IonFabButton } from '@ionic/react';
import { Plus } from 'lucide-react';

interface TransactionFabProps {
  label?: string;
  onClick: () => void;
}

export const TransactionFab = ({ label = 'Add transaction', onClick }: TransactionFabProps) => (
  <IonFab slot="fixed" vertical="bottom" horizontal="end" className="transaction-fab">
    <IonFabButton type="button" aria-label={label} aria-haspopup="dialog" title={label} onClick={onClick}>
      <Plus aria-hidden="true" />
    </IonFabButton>
  </IonFab>
);
