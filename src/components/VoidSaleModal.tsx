import React, { useEffect, useRef, useState } from 'react';
import { Ban, CircleExclamationPoint, X } from 'lucide-react';
import { MAX_VOID_REASON_CHARS, Sale } from '../utils/sales';
import { formatSaleNumber } from '../utils/saleSnapshot';
import { formatAmount, errorMessage } from './uiFormat';

interface VoidSaleModalProps {
  /** `null` = fermé. */
  sale: Sale | null;
  onClose: () => void;
  onConfirm: (sale: Sale, reason: string) => Promise<void>;
}

/**
 * Annulation d'une vente, avec son motif.
 *
 * Une vente ne se modifie pas et ne s'efface pas (D53) : elle s'annule, et l'annulation porte un
 * motif écrit. Le motif est obligatoire parce que c'est la seule trace de ce qui s'est passé à
 * l'entrée — « mauvaise catégorie », « le client s'est ravisé » — et qu'on la relira à la clôture,
 * quand l'écart de caisse devra s'expliquer.
 *
 * Le ticket déjà remis au client, lui, n'est pas repris par le logiciel : si le client est encore
 * là, on récupère le papier.
 */
const VoidSaleModal: React.FC<VoidSaleModalProps> = ({ sale, onClose, onConfirm }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!sale) return;
    /* eslint-disable react-hooks/set-state-in-effect -- réinitialisation à chaque ouverture */
    setReason('');
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    reasonRef.current?.focus();
  }, [sale]);

  if (!sale) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = reason.trim();
    if (trimmed.length === 0) {
      setError('Motif obligatoire : il sera relu à la clôture pour expliquer l\'écart de caisse.');
      return;
    }

    setBusy(true);
    try {
      await onConfirm(sale, trimmed);
    } catch (err) {
      setError(errorMessage(err, "Erreur lors de l'annulation."));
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
      aria-labelledby="void-sale-title"
    >
      <div className="panel shadow-modal max-w-md w-full mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between px-4 py-3 border-b border-surface-line-soft">
          <div className="flex items-center gap-2">
            <Ban className="h-4 w-4 text-danger" />
            <h3 id="void-sale-title" className="title-3">
              Annuler la vente {formatSaleNumber(sale.postCode, sale.number)}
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
          <p className="text-sm text-ink-muted">
            {formatAmount(sale.total)} sortiront des totaux de la soirée. La vente reste dans
            l'historique, barrée, avec son motif. Si le client est encore là, récupérez le ticket papier.
          </p>

          <div>
            <label htmlFor="void-reason" className="block text-xs font-medium text-ink-muted mb-1">
              Motif <span className="text-danger">*</span>
            </label>
            <input
              id="void-reason"
              ref={reasonRef}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={MAX_VOID_REASON_CHARS}
              placeholder="Mauvaise catégorie, client s'est ravisé…"
              className="input-field"
              disabled={busy}
            />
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
              Garder la vente
            </button>
            <button
              type="submit"
              disabled={busy || reason.trim().length === 0}
              className="btn btn-danger disabled:opacity-50 disabled:pointer-events-none"
            >
              {busy ? 'Annulation...' : 'Annuler la vente'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default VoidSaleModal;
