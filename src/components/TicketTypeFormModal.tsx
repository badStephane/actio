import React, { useEffect, useRef, useState } from 'react';
import { CircleExclamationPoint, Ticket, X } from 'lucide-react';
import { MAX_TICKET_LABEL_CHARS, TicketType } from '../types';
import { addTicketType, updateTicketType } from '../utils/ticketTypes';
import { parseAmountXof } from '../utils/amount';
import { COLOR_PALETTE } from './activityColors';
import { errorMessage } from './uiFormat';

interface TicketTypeFormModalProps {
  open: boolean;
  /** `null` = création. */
  ticketType: TicketType | null;
  activityId: string;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Saisie d'une catégorie de tickets : libellé, prix, couleur, et la quantité reçue si on compte
 * ses souches (D60).
 *
 * Le prix se saisit en TEXTE et non en nombre : les opérateurs tapent « 10 000 » avec des espaces,
 * et `parseAmountXof` refuse les séparateurs ambigus (« 10,000 ») plutôt que de les deviner —
 * c'est la leçon de QA-02, et elle vaut autant à la caisse qu'à l'import.
 */
const TicketTypeFormModal: React.FC<TicketTypeFormModalProps> = ({
  open,
  ticketType,
  activityId,
  onClose,
  onSaved,
}) => {
  const [label, setLabel] = useState('');
  const [price, setPrice] = useState('');
  const [color, setColor] = useState<string>(COLOR_PALETTE[0]);
  const [received, setReceived] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const labelRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect -- réinitialisation à chaque ouverture, même patron qu'ActivityFormModal */
    setLabel(ticketType?.label ?? '');
    setPrice(ticketType ? String(ticketType.unitPrice) : '');
    setColor(ticketType?.color ?? COLOR_PALETTE[0]);
    setReceived(ticketType?.receivedQty !== undefined ? String(ticketType.receivedQty) : '');
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    labelRef.current?.focus();
  }, [open, ticketType]);

  if (!open) return null;

  const isEdit = ticketType !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = label.trim();
    if (trimmed.length === 0) {
      setError('Le libellé est obligatoire.');
      return;
    }
    const unitPrice = parseAmountXof(price);
    if (unitPrice === null) {
      setError('Prix invalide : un entier en francs CFA, sans virgule (ex. 10 000).');
      return;
    }
    let receivedQty: number | undefined;
    if (received.trim().length > 0) {
      const parsed = parseAmountXof(received);
      if (parsed === null) {
        setError('Quantité reçue invalide : un nombre entier, ou rien.');
        return;
      }
      receivedQty = parsed;
    }

    setBusy(true);
    try {
      if (ticketType) {
        await updateTicketType({ ...ticketType, label: trimmed, unitPrice, color, receivedQty });
      } else {
        await addTicketType({ activityId, label: trimmed, unitPrice, color, receivedQty });
      }
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Erreur lors de l'enregistrement."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-type-form-title"
    >
      <div className="panel shadow-modal max-w-md w-full mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between px-4 py-3 border-b border-surface-line-soft">
          <div className="flex items-center gap-2">
            <Ticket className="h-4 w-4 text-accent" />
            <h3 id="ticket-type-form-title" className="title-3">
              {isEdit ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="btn-icon -mr-2 text-ink-muted hover:text-ink hover:bg-surface-muted"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3">
          <div>
            <label htmlFor="ticket-label" className="block text-xs font-medium text-ink-muted mb-1">
              Libellé <span className="text-danger">*</span>
            </label>
            <input
              id="ticket-label"
              ref={labelRef}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={MAX_TICKET_LABEL_CHARS}
              placeholder="VIP, Ordinaire, Sacré…"
              className="input-field"
              disabled={busy}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ticket-price" className="block text-xs font-medium text-ink-muted mb-1">
                Prix du ticket <span className="text-danger">*</span>
              </label>
              <input
                id="ticket-price"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                inputMode="numeric"
                placeholder="10 000"
                className="input-field tabular-nums"
                disabled={busy}
              />
            </div>
            <div>
              <label htmlFor="ticket-received" className="block text-xs font-medium text-ink-muted mb-1">
                Tickets reçus
              </label>
              <input
                id="ticket-received"
                value={received}
                onChange={(e) => setReceived(e.target.value)}
                inputMode="numeric"
                placeholder="facultatif"
                className="input-field tabular-nums"
                disabled={busy}
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-ink-muted mb-1">Couleur</span>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Couleur ${c}`}
                  aria-pressed={color === c}
                  disabled={busy}
                  className={`h-6 w-6 rounded-full border-2 transition-transform ${
                    color === c ? 'border-ink scale-110' : 'border-swatch-ring'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 px-2 py-1.5 bg-red-50 border border-red-200 rounded-tight text-xs text-red-700"
            >
              <CircleExclamationPoint className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-surface-line-soft">
            <button type="button" onClick={onClose} className="btn btn-default" disabled={busy}>
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy || label.trim().length === 0}
              className="btn btn-primary disabled:opacity-50 disabled:pointer-events-none"
            >
              {busy ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TicketTypeFormModal;
