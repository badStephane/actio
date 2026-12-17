import React from 'react';
import { Archive, ArchiveArrowUp, Pencil, Ticket, Trash } from 'lucide-react';
import { TicketType } from '../types';
import { formatAmount } from './uiFormat';

interface TicketTypeRowProps {
  ticketType: TicketType;
  onEdit: (t: TicketType) => void;
  onArchive: (t: TicketType) => void;
  onDelete: (t: TicketType) => void;
}

/**
 * Une catégorie de tickets. Le PRIX est ce qu'on vient vérifier à 20 h avant d'ouvrir la caisse :
 * gros, aligné à droite, en chiffres tabulaires. Même patron de ligne qu'une activité (U16, U17) :
 * actions en boutons icônes de 36 px, archivée en texte secondaire avec un badge.
 */
const TicketTypeRow: React.FC<TicketTypeRowProps> = ({ ticketType: t, onEdit, onArchive, onDelete }) => {
  const isArchived = Boolean(t.archivedAt);

  return (
    <div className="panel px-3 py-2.5 flex flex-wrap items-center gap-3">
      <span
        className="h-3 w-3 rounded-full shrink-0 border border-swatch-ring"
        style={{ backgroundColor: t.color }}
        aria-hidden="true"
      />
      <div className="flex-1 min-w-40">
        <div className="flex items-center gap-2">
          <h3 className={`text-sm font-semibold truncate ${isArchived ? 'text-ink-muted' : 'text-ink'}`}>{t.label}</h3>
          {isArchived && (
            <span className="px-2 py-0.5 rounded-full bg-fill-neutral text-xs font-semibold text-ink-soft">Archivée</span>
          )}
        </div>
        {t.receivedQty !== undefined && (
          <p className="text-sm text-ink-muted mt-0.5 inline-flex items-center gap-1 tabular-nums">
            <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            {t.receivedQty} reçu{t.receivedQty > 1 ? 's' : ''}
          </p>
        )}
      </div>

      <span className={`text-base font-semibold tabular-nums shrink-0 ${isArchived ? 'text-ink-muted' : 'text-ink'}`}>
        {formatAmount(t.unitPrice)}
      </span>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onEdit(t)}
          aria-label={`Modifier ${t.label}`}
          title="Modifier"
          className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onArchive(t)}
          aria-label={isArchived ? `Réactiver ${t.label}` : `Archiver ${t.label}`}
          title={isArchived ? 'Réactiver' : 'Archiver'}
          className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
        >
          {isArchived ? <ArchiveArrowUp className="h-4 w-4" aria-hidden="true" /> : <Archive className="h-4 w-4" aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={() => onDelete(t)}
          aria-label={`Supprimer ${t.label}`}
          title="Supprimer"
          className="btn-icon text-danger hover:bg-danger-soft"
        >
          <Trash className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default TicketTypeRow;
