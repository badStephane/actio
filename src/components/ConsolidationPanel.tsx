import React from 'react';
import { Trash, Users } from 'lucide-react';
import { Consolidation } from '../utils/consolidation';
import { formatAmount, formatSaleTime } from './uiFormat';
import { ImportedClosure } from '../utils/importedClosures';

interface ConsolidationPanelProps {
  consolidation: Consolidation;
  imported: readonly ImportedClosure[];
  busy: boolean;
  onRemove: (postCode: string) => void;
}

/**
 * Toute la soirée, postes réunis : le chiffre que le trésorier attend quand les trois entrées
 * rapportent leurs sacs.
 *
 * Chaque poste reste nommé et distinct — on consolide pour additionner, pas pour masquer : si une
 * entrée a vendu deux fois moins, ou a vendu à un autre prix, cela doit se voir ici. Les fiches
 * reçues portent leur heure d'import, parce qu'une fiche de 2 h n'est pas une clôture de fin.
 */
const ConsolidationPanel: React.FC<ConsolidationPanelProps> = ({
  consolidation,
  imported,
  busy,
  onRemove,
}) => {
  const importedAtByPost = new Map(imported.map((entry) => [entry.postCode, entry.importedAt]));

  return (
    <section className="panel p-4 mb-3">
      <h2 className="title-4 mb-2 inline-flex items-center gap-2">
        <Users className="h-4 w-4 text-accent" aria-hidden="true" />
        Toute la soirée ({consolidation.posts.length} postes)
      </h2>

      <ul className="space-y-1.5">
        {consolidation.posts.map((post) => (
          <li
            key={post.postCode}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-surface-line-soft pb-1.5 last:border-0"
          >
            <span className="text-sm font-semibold text-ink tabular-nums">
              {post.postCode}
              {post.postLabel ? ` · ${post.postLabel}` : ''}
            </span>
            {post.isOwn ? (
              <span className="px-2 py-0.5 rounded-full bg-fill-neutral text-xs font-semibold text-ink-soft">
                Ce poste
              </span>
            ) : (
              <span className="text-xs text-ink-muted tabular-nums">
                fiche reçue le {formatSaleTime(importedAtByPost.get(post.postCode) ?? 0)}
              </span>
            )}
            <span className="text-sm text-ink-muted tabular-nums ml-auto">
              {`${post.ticketCount} ticket(s)`}
            </span>
            <span className="text-sm font-semibold text-ink tabular-nums w-28 text-right">
              {formatAmount(post.total)}
            </span>
            {!post.isOwn && (
              <button
                type="button"
                onClick={() => onRemove(post.postCode)}
                disabled={busy}
                aria-label={`Retirer la fiche du poste ${post.postCode}`}
                title="Retirer cette fiche"
                className="btn-icon text-danger hover:bg-danger-soft"
              >
                <Trash className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>

      <div className="border-t border-surface-line-soft mt-3 pt-3 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-ink-soft tabular-nums">
            {`TOTAL SOIRÉE · ${consolidation.ticketCount} ticket(s) · ${consolidation.saleCount} vente(s)`}
          </span>
          <span className="text-xl font-extrabold text-ink tabular-nums">
            {formatAmount(consolidation.total)}
          </span>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm text-ink-muted">Espèces à remettre, tous postes</span>
          <span className="text-sm font-semibold text-ink tabular-nums">
            {formatAmount(consolidation.cashToRemit)}
          </span>
        </div>
        {consolidation.voidedCount > 0 && (
          <p className="text-sm text-ink-muted tabular-nums">
            {`${consolidation.voidedCount} annulation(s) sur la soirée, ${formatAmount(consolidation.voidedTotal)} hors totaux.`}
          </p>
        )}
      </div>

      <h3 className="title-4 mt-4 mb-2">Tickets de la soirée</h3>
      <ul className="space-y-1">
        {consolidation.lines.map((line) => (
          <li
            key={`${line.ticketTypeId}@${line.unitPrice}`}
            className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
          >
            <span className="text-ink tabular-nums">
              {`${line.quantity} × ${line.label} à ${formatAmount(line.unitPrice)}`}
            </span>
            <span className="text-ink font-semibold tabular-nums">{formatAmount(line.revenue)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default ConsolidationPanel;
