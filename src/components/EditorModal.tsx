import { IonAlert, IonModal } from '@ionic/react';
import { CircleAlert, Eye, Trash2, X } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';

interface EditorModalProps {
  isOpen: boolean;
  title: string;
  headerAction?: ReactNode;
  className?: string;
  submitLabel: string;
  children: ReactNode;
  error: string;
  onDismiss: () => void;
  onSubmit: () => boolean;
  removal?: {
    label: string;
    title: string;
    message: string;
    onConfirm: () => void | false;
  };
}

export const EditorModal = ({
  isOpen, title, headerAction, className, submitLabel, children, error, onDismiss, onSubmit, removal,
}: EditorModalProps) => {
  const modal = useRef<HTMLIonModalElement>(null);
  const submitting = useRef(false);
  const modalAttributes = useMemo(() => ({ 'aria-label': title }), [title]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dismiss = () => void modal.current?.dismiss();

  return (
    <IonModal
      key={title}
      ref={modal}
      className={className ? `form-modal ${className}` : 'form-modal'}
      isOpen={isOpen}
      htmlAttributes={modalAttributes}
      onDidDismiss={() => {
        submitting.current = false;
        onDismiss();
      }}
    >
      <form
        className="editor-form"
        aria-label={title}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // A partial number such as "1e" has an empty value, just like an omitted fee.
          const invalid = Array.from(event.currentTarget.querySelectorAll('input'))
            .find((input) => input.validity.badInput);
          if (invalid) {
            invalid.reportValidity();
            return;
          }
          if (submitting.current || !onSubmit()) return;
          submitting.current = true;
          dismiss();
        }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          {headerAction}
          <button type="button" className="icon-button" onClick={dismiss} aria-label="Close"><X /></button>
        </div>
        <div className="form-stack">{children}</div>
        <div className="modal-footer">
          {error && <p className="form-error" role="alert"><CircleAlert />{error}</p>}
          <div className="form-actions">
            {removal && (
              <button
                type="button"
                className="danger-link"
                onClick={() => setConfirmDelete(true)}
                aria-label={removal.label}
              >
                <Trash2 /> Delete
              </button>
            )}
            <button type="button" className="button" onClick={dismiss}>Cancel</button>
            <button type="submit" className="button button-primary">{submitLabel}</button>
          </div>
        </div>
      </form>

      {removal && (
        <IonAlert
          isOpen={confirmDelete}
          header={removal.title}
          message={removal.message}
          buttons={[
            { text: 'Cancel', role: 'cancel' },
            {
              text: 'Delete',
              role: 'destructive',
              handler: () => {
                if (removal.onConfirm() !== false) dismiss();
              },
            },
          ]}
          onDidDismiss={() => setConfirmDelete(false)}
        />
      )}
    </IonModal>
  );
};

interface AmountFieldProps {
  label: string;
  value: string;
  hidden?: boolean;
  onMax?: () => void;
  onChange: (value: string) => void;
}

export const AmountField = ({ label, value, hidden, onChange, onMax }: AmountFieldProps) => {
  const id = useId();
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="form-field">
      <div className="amount-field-label">
        <label htmlFor={id}>{label}</label>
        {onMax && <button type="button" aria-label="Use full balance" onClick={onMax}>Max</button>}
      </div>
      {hidden && value && !revealed ? (
        <button
          id={id}
          type="button"
          className="masked-amount"
          aria-label={`Show ${label} to edit`}
          onClick={() => setRevealed(true)}
        >
          •••••• <Eye />
        </button>
      ) : (
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step="any"
          placeholder="0.00"
          value={value}
          autoFocus={revealed}
          onFocus={() => setRevealed(true)}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => setRevealed(false)}
        />
      )}
    </div>
  );
};

export const ValuePreview = ({ label, value, caption }: { label: string; value: string; caption: string }) => (
  <div className="value-preview" aria-live="polite">
    <div><span>{label}</span><small>{caption}</small></div>
    <strong>{value}</strong>
  </div>
);
