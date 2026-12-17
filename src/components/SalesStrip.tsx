import React from 'react';
import { Ban, Printer } from 'lucide-react';
import { isSaleVoided, Sale } from '../utils/sales';
import { formatSaleNumber, snapshotTicketCount } from '../utils/saleSnapshot';
import { formatAmount, formatSaleTime } from './uiFormat';

interface SalesStripProps {
  sales: readonly Sale[];
  busy: boolean;
  onReprint: (sale: Sale) => void;
  onVoid: (sale: Sale) => void;
}

/**
 * Les dernières ventes du poste, la plus récente d'abord.
 *
 * Les annulations restent visibles, barrées : les faire disparaître laisserait l'opérateur croire
 * qu'il a raté son annulation, et il recommencerait sur la vente suivante.
 *
 * Deux gestes seulement, ceux de la vraie vie à l'entrée : réimprimer quand le rouleau a coincé,
 * annuler quand on s'est trompé de catégorie. Une vente ne se modifie jamais (D53).
 */
const SalesStrip: React.FC<SalesStripProps> = ({ sales, busy, onReprint, onVoid }) => {
  if (sales.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        Aucune vente encore sur ce poste. La première portera le numéro 0001.
      </p>
    );
  }

  return (
    <ul className="space-y-1.5">
      {sales.map((sale) => {
        const voided = isSaleVoided(sale);
        const number = formatSaleNumber(sale.postCode, sale.number);
        return (
          <li key={sale.id} className="panel px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className={`text-sm font-semibold tabular-nums ${voided ? 'text-ink-muted line-through' : 'text-ink'}`}
            >
              {number}
            </span>
            <span className="text-sm text-ink-muted tabular-nums">
              {snapshotTicketCount(sale.snapshot)} ticket(s)
            </span>
            <span className="text-sm text-ink-muted tabular-nums">{formatSaleTime(sale.soldAt)}</span>
            <span
              className={`text-sm font-semibold tabular-nums ml-auto ${
                voided ? 'text-ink-muted line-through' : 'text-ink'
              }`}
            >
              {formatAmount(sale.total)}
            </span>

            {voided ? (
              <span className="px-2 py-0.5 rounded-full bg-fill-neutral text-xs font-semibold text-ink-soft">
                Annulée{sale.voidReason ? ` · ${sale.voidReason}` : ''}
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onReprint(sale)}
                  disabled={busy}
                  aria-label={`Réimprimer le ticket ${number}`}
                  title="Réimprimer (DUPLICATA)"
                  className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onVoid(sale)}
                  disabled={busy}
                  aria-label={`Annuler la vente ${number}`}
                  title="Annuler la vente"
                  className="btn-icon text-danger hover:bg-danger-soft"
                >
                  <Ban className="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default SalesStrip;
