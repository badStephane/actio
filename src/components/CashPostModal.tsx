import React, { useEffect, useRef, useState } from 'react';
import { CircleExclamationPoint, Store, X } from 'lucide-react';
import { CashPost, MAX_POST_CODE_CHARS, normalizePostCode, saveCashPost } from '../utils/cashPost';
import { errorMessage } from './uiFormat';

interface CashPostModalProps {
  open: boolean;
  /** `null` = poste jamais réglé : c'est le premier démarrage de la caisse. */
  post: CashPost | null;
  onClose: () => void;
  onSaved: (post: CashPost) => void;
}

/**
 * Réglage du poste de caisse : son code et le nom du vendeur.
 *
 * Le code préfixe tous les numéros de vente (E1-0042, D54) et ne se devine pas : deux postes qui
 * s'appelleraient pareil rendraient la consolidation de fin de soirée indéchiffrable. Il est donc
 * demandé AVANT la première vente, pas après.
 *
 * Changer le code plus tard ne renumérote rien : chaque vente garde celui qui était en vigueur
 * quand l'argent a été reçu.
 */
const CashPostModal: React.FC<CashPostModalProps> = ({ open, post, onClose, onSaved }) => {
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect -- réinitialisation à chaque ouverture */
    setCode(post?.code ?? '');
    setLabel(post?.label ?? '');
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    codeRef.current?.focus();
  }, [open, post]);

  if (!open) return null;

  const isFirstRun = post === null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // La normalisation est la même qu'en base : majuscules, tirets, rien d'autre.
    const normalized = normalizePostCode(code);
    if (normalized.length === 0) {
      setError('Code du poste obligatoire : des lettres ou des chiffres, par exemple E1 ou ENTREE-2.');
      return;
    }

    setBusy(true);
    try {
      const saved = await saveCashPost({ code: normalized, label: label.trim() });
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, "Erreur lors de l'enregistrement du poste."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={isFirstRun ? undefined : onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cash-post-title"
    >
      <div className="panel shadow-modal max-w-md w-full mx-4 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between px-4 py-3 border-b border-surface-line-soft">
          <div className="flex items-center gap-2">
            <Store className="h-4 w-4 text-accent" />
            <h3 id="cash-post-title" className="title-3">
              {isFirstRun ? 'Réglez ce poste de caisse' : 'Poste de caisse'}
            </h3>
          </div>
          {/* Au premier démarrage il n'y a rien à fermer : sans poste, aucune vente n'est possible. */}
          {!isFirstRun && (
            <button
              onClick={onClose}
              className="btn-icon -mr-2 text-ink-muted hover:text-ink hover:bg-surface-muted"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3">
          <p className="text-sm text-ink-muted">
            Le code du poste préfixe chaque numéro de ticket, par exemple <span className="font-semibold">E1-0042</span>.
            Donnez un code différent à chaque poste de la soirée : c'est ce qui permet de recoller les
            caisses à la fin.
          </p>

          <div>
            <label htmlFor="post-code" className="block text-xs font-medium text-ink-muted mb-1">
              Code du poste <span className="text-danger">*</span>
            </label>
            <input
              id="post-code"
              ref={codeRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={MAX_POST_CODE_CHARS}
              placeholder="E1"
              className="input-field uppercase"
              disabled={busy}
            />
          </div>

          <div>
            <label htmlFor="post-label" className="block text-xs font-medium text-ink-muted mb-1">
              Vendeur à ce poste
            </label>
            <input
              id="post-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="facultatif"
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
            {!isFirstRun && (
              <button type="button" onClick={onClose} className="btn btn-default" disabled={busy}>
                Annuler
              </button>
            )}
            <button
              type="submit"
              disabled={busy || code.trim().length === 0}
              className="btn btn-primary disabled:opacity-50 disabled:pointer-events-none"
            >
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CashPostModal;
