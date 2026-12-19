import React from 'react';
import { Minus, Plus, Trash } from 'lucide-react';
import { Cart, cartTicketCount, cartTotal, changeFor, isCartEmpty } from '../utils/cart';
import { PaymentType } from '../utils/sales';
import PaymentSegment from './PaymentSegment';
import { formatAmount } from './uiFormat';
import { useWriteLocked } from './useWriteLocked';

interface CartPanelProps {
  cart: Cart;
  paymentType: PaymentType;
  /** Montant remis par le client, tel que saisi : jamais enregistré (D59). */
  given: string;
  busy: boolean;
  onIncrement: (ticketTypeId: string) => void;
  onDecrement: (ticketTypeId: string) => void;
  onRemove: (ticketTypeId: string) => void;
  onPaymentTypeChange: (type: PaymentType) => void;
  onGivenChange: (given: string) => void;
  onClear: () => void;
  onCheckout: () => void;
}

/**
 * Le panier : ce que l'opérateur annonce au client avant d'encaisser.
 *
 * Le TOTAL est l'élément le plus gros de l'écran, parce que c'est le seul chiffre qui se dit à
 * voix haute. Le rendu de monnaie est une aide au comptage affichée sous le total, jamais une
 * donnée enregistrée (D59) : le tiroir-caisse reste l'autorité.
 */
const CartPanel: React.FC<CartPanelProps> = ({
  cart,
  paymentType,
  given,
  busy,
  onIncrement,
  onDecrement,
  onRemove,
  onPaymentTypeChange,
  onGivenChange,
  onClear,
  onCheckout,
}) => {
  const locked = useWriteLocked();
  const total = cartTotal(cart);
  const count = cartTicketCount(cart);
  const empty = isCartEmpty(cart);
  const change = changeFor(total, given);
  // Les espèces seules appellent un rendu de monnaie : on ne rend pas la monnaie sur un Wave.
  const showChange = paymentType === 'cash';

  return (
    <div className="panel p-3 flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="title-3">Panier</h2>
        {!empty && (
          <button
            type="button"
            onClick={onClear}
            className="btn btn-ghost btn-sm text-ink-muted"
            disabled={busy}
          >
            Vider
          </button>
        )}
      </div>

      {empty ? (
        <p className="text-sm text-ink-muted py-6 text-center">
          Appuyez sur une catégorie pour commencer. Rien n'est encaissé tant que vous n'avez pas validé.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {cart.map((line) => (
            <li key={line.ticketTypeId} className="flex items-center gap-2">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onDecrement(line.ticketTypeId)}
                  aria-label={`Retirer un ${line.label}`}
                  className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
                  disabled={busy}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-7 text-center text-sm font-bold tabular-nums" aria-hidden="true">
                  {line.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => onIncrement(line.ticketTypeId)}
                  aria-label={`Ajouter un ${line.label}`}
                  className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
                  disabled={busy}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <span className="flex-1 min-w-0 text-sm font-medium text-ink truncate">
                {line.quantity} × {line.label}
              </span>
              <span className="text-sm font-semibold text-ink tabular-nums shrink-0">
                {formatAmount(line.quantity * line.unitPrice)}
              </span>
              <button
                type="button"
                onClick={() => onRemove(line.ticketTypeId)}
                aria-label={`Supprimer la ligne ${line.label}`}
                className="btn-icon text-danger hover:bg-danger-soft shrink-0"
                disabled={busy}
              >
                <Trash className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="border-t border-surface-line-soft pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-ink-soft">
            TOTAL
            {count > 0 && <span className="font-normal text-ink-muted"> · {count} ticket{count > 1 ? 's' : ''}</span>}
          </span>
          <span className="text-2xl font-extrabold text-ink tabular-nums">{formatAmount(total)}</span>
        </div>
      </div>

      <PaymentSegment value={paymentType} onChange={onPaymentTypeChange} />

      {showChange && (
        <div>
          <label htmlFor="cart-given" className="block text-xs font-medium text-ink-muted mb-1">
            Montant remis
          </label>
          <input
            id="cart-given"
            value={given}
            onChange={(e) => onGivenChange(e.target.value)}
            inputMode="numeric"
            placeholder="facultatif"
            className="input-field tabular-nums"
            disabled={busy}
          />
          {/* Aide au comptage, affichée et jamais enregistrée (D59). */}
          <p
            className={`text-sm mt-1 tabular-nums ${
              change.status === 'invalid' || change.status === 'short' ? 'text-danger' : 'text-ink-soft'
            }`}
            role="status"
          >
            {change.status === 'invalid' && 'Montant illisible : un entier en francs CFA.'}
            {change.status === 'short' && `Il manque ${formatAmount(change.missing)}.`}
            {change.status === 'exact' && 'Compte juste, rien à rendre.'}
            {change.status === 'change' && `À rendre : ${formatAmount(change.due)}`}
          </p>
        </div>
      )}

      {/* La caisse reste ouverte en lecture (réimpression, clôture) : seul l'encaissement ferme.
          Le refus ferme ici ET dans la couche données ; ici, c'est pour ne pas composer un panier
          entier avant de l'apprendre. */}
      <button
        type="button"
        onClick={onCheckout}
        disabled={busy || empty || locked}
        title={locked ? "L'encaissement est fermé : voir le bandeau en haut de l'écran." : undefined}
        className="btn btn-success w-full min-h-12 text-base font-bold disabled:opacity-50 disabled:pointer-events-none"
      >
        {busy ? 'Encaissement...' : `Encaisser ${formatAmount(total)}`}
      </button>
    </div>
  );
};

export default CartPanel;
