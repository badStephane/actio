import React from 'react';
import { TicketType } from '../types';
import { formatAmount } from './uiFormat';

interface TicketPadProps {
  ticketTypes: readonly TicketType[];
  /** Quantités déjà au panier, par catégorie : le bouton porte son propre compteur. */
  quantities: Readonly<Record<string, number>>;
  onAdd: (type: TicketType) => void;
  disabled?: boolean;
}

/**
 * La grille de la caisse : un gros bouton par catégorie, le prix dessous.
 *
 * Ces boutons sont pressés debout, dans le noir, avec la musique à fond et quelqu'un qui tend un
 * billet : ils sont donc larges (96 px de haut), espacés, et portent la couleur de leur catégorie
 * en bandeau — la couleur n'est jamais SEULE porteuse de l'information, le libellé est écrit.
 *
 * Le compteur sur le bouton évite l'aller-retour vers le panier pour savoir où on en est.
 */
const TicketPad: React.FC<TicketPadProps> = ({ ticketTypes, quantities, onAdd, disabled = false }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
    {ticketTypes.map((type) => {
      const quantity = quantities[type.id] ?? 0;
      return (
        <button
          key={type.id}
          type="button"
          onClick={() => onAdd(type)}
          disabled={disabled}
          aria-label={`Ajouter un ticket ${type.label} à ${formatAmount(type.unitPrice)}`}
          className="relative panel min-h-24 p-3 pt-4 flex flex-col items-center justify-center gap-1 text-center
            transition-colors duration-fast hover:bg-surface-muted active:bg-surface-muted
            disabled:opacity-50 disabled:pointer-events-none overflow-hidden"
        >
          <span
            className="absolute inset-x-0 top-0 h-1.5"
            style={{ backgroundColor: type.color }}
            aria-hidden="true"
          />
          {quantity > 0 && (
            <span
              className="absolute top-2.5 right-2 min-w-6 px-1.5 py-0.5 rounded-full bg-accent text-white text-xs font-bold tabular-nums"
              aria-hidden="true"
            >
              {quantity}
            </span>
          )}
          <span className="text-sm font-semibold text-ink leading-tight line-clamp-2">{type.label}</span>
          <span className="text-base font-bold text-ink tabular-nums">{formatAmount(type.unitPrice)}</span>
        </button>
      );
    })}
  </div>
);

export default TicketPad;
