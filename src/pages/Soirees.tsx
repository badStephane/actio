import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Archive, ArchiveArrowUp, CalendarDays, FileUp, Pencil, Plus, Ticket, Trash } from 'lucide-react';
import { Activity } from '../types';
import { archiveActivity, deleteActivity, getActivities, unarchiveActivity } from '../utils/activities';
import { getTicketTypes } from '../utils/ticketTypes';
import { parseSoireeSheet } from '../utils/soireeFile';
import { applySoireeSheet } from '../utils/soireeSync';
import { openActioFile } from '../utils/actioFiles';
import ActivityFormModal from '../components/ActivityFormModal';
import ConfirmModal from '../components/ConfirmModal';
import LoadError from '../components/LoadError';
import Toast from '../components/Toast';
import { useToast } from '../components/useToast';
import { errorMessage, formatDateShort } from '../components/uiFormat';

/**
 * Les soirées : l'entrée de l'espace Billetterie.
 *
 * Une soirée EST une activité portant `kind = 'billetterie'` (D52), mais elle ne croise jamais
 * les activités d'inscription : ni dans cette liste, ni dans le formulaire d'inscription.
 */
const Soirees: React.FC = () => {
  const navigate = useNavigate();
  const [soirees, setSoirees] = useState<Activity[]>([]);
  const [typeCounts, setTypeCounts] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Activity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const { toast, showToast, closeToast } = useToast();

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const list = await getActivities(true, 'billetterie');
      // Le nombre de catégories dit si la soirée est prête à vendre : c'est l'information utile ici.
      const counts = await Promise.all(list.map((s) => getTicketTypes(s.id, true)));
      setSoirees(list);
      setTypeCounts(Object.fromEntries(list.map((s, i) => [s.id, counts[i].length])));
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au montage, même patron que les Activités
    void load();
  }, [load]);

  /** Reçoit le réglage d'une soirée venu d'un autre poste : mêmes catégories, mêmes prix (D55). */
  const handleImport = async () => {
    setIsImporting(true);
    try {
      const raw = await openActioFile('Importer le réglage d\'une soirée');
      if (raw === null) return;
      const sheet = parseSoireeSheet(raw);
      await applySoireeSheet(sheet);
      await load();
      showToast('success', `Soirée « ${sheet.activity.name} » importée avec ${sheet.ticketTypes.length} catégorie(s).`);
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'import de la soirée."));
    } finally {
      setIsImporting(false);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      if (archiveTarget.archivedAt) {
        await unarchiveActivity(archiveTarget.id);
        showToast('success', 'Soirée réactivée.');
      } else {
        await archiveActivity(archiveTarget.id);
        showToast('success', 'Soirée archivée.');
      }
      await load();
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'opération."));
    } finally {
      setArchiveTarget(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteActivity(deleteTarget.id);
      showToast('success', 'Soirée supprimée.');
      await load();
    } catch (error) {
      // Ex. « Cette soirée a déjà des ventes : archivez-la plutôt. » (RESTRICT du schéma, D63)
      showToast('error', errorMessage(error, 'Erreur lors de la suppression.'));
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  if (isLoading) {
    return (
      <div className="page">
        <div className="space-y-2" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="panel h-16 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return <LoadError message="Impossible de charger les soirées." onRetry={() => void load()} />;
  }

  const active = soirees.filter((s) => !s.archivedAt);
  const archived = soirees.filter((s) => s.archivedAt);

  const renderRow = (s: Activity) => {
    const count = typeCounts[s.id] ?? 0;
    const isArchived = Boolean(s.archivedAt);
    return (
      <div key={s.id} className="panel px-3 py-2.5 flex flex-wrap items-center gap-3">
        <span
          className="h-3 w-3 rounded-full shrink-0 border border-swatch-ring"
          style={{ backgroundColor: s.color }}
          aria-hidden="true"
        />
        <div className="flex-1 min-w-48">
          <div className="flex items-center gap-2">
            <h3 className={`text-sm font-semibold truncate ${isArchived ? 'text-ink-muted' : 'text-ink'}`}>{s.name}</h3>
            {isArchived && (
              <span className="px-2 py-0.5 rounded-full bg-fill-neutral text-xs font-semibold text-ink-soft">Archivée</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted mt-0.5">
            {s.eventDate && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {formatDateShort(s.eventDate)}
              </span>
            )}
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
              {count} catégorie{count > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => navigate(`/soirees/${s.id}/tickets`)}
            className="btn btn-default btn-sm"
            aria-label={`Catégories de ${s.name}`}
          >
            <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            Catégories
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(s);
              setFormOpen(true);
            }}
            aria-label={`Modifier ${s.name}`}
            title="Modifier"
            className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setArchiveTarget(s)}
            aria-label={isArchived ? `Réactiver ${s.name}` : `Archiver ${s.name}`}
            title={isArchived ? 'Réactiver' : 'Archiver'}
            className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
          >
            {isArchived ? <ArchiveArrowUp className="h-4 w-4" aria-hidden="true" /> : <Archive className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(s)}
            aria-label={`Supprimer ${s.name}`}
            title="Supprimer"
            className="btn-icon text-danger hover:bg-danger-soft"
          >
            <Trash className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="page">
      <div className="flex flex-wrap items-center justify-end gap-2 mb-4">
        <button
          type="button"
          onClick={() => void handleImport()}
          className="btn btn-default"
          disabled={isImporting}
          title="Reprendre le réglage d'un autre poste"
        >
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          Importer une soirée
        </button>
        <button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="btn btn-primary"
        >
          <Plus className="h-3.5 w-3.5" />
          Nouvelle soirée
        </button>
      </div>

      {active.length === 0 && archived.length === 0 ? (
        <div className="panel p-8 text-center text-ink-muted">
          <p className="text-sm">Aucune soirée. Créez la première, puis ses catégories de tickets.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {active.length > 0 && <div className="space-y-2">{active.map(renderRow)}</div>}
          {archived.length > 0 && (
            <div>
              <h2 className="title-4 mb-2 mt-4">Archivées ({archived.length})</h2>
              <div className="space-y-2">{archived.map(renderRow)}</div>
            </div>
          )}
        </div>
      )}

      <ActivityFormModal
        open={formOpen}
        activity={editing}
        kind="billetterie"
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          setEditing(null);
          void load();
          showToast('success', 'Soirée enregistrée.');
        }}
      />

      <ConfirmModal
        open={archiveTarget !== null}
        title={archiveTarget?.archivedAt ? 'Réactiver la soirée' : 'Archiver la soirée'}
        message={
          archiveTarget?.archivedAt
            ? `« ${archiveTarget?.name} » sera de nouveau proposée à la caisse.`
            : `« ${archiveTarget?.name} » sortira de la caisse. Ses ventes et sa clôture restent intactes.`
        }
        confirmLabel={archiveTarget?.archivedAt ? 'Réactiver' : 'Archiver'}
        onConfirm={confirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        title="Supprimer la soirée"
        message={`« ${deleteTarget?.name} » et ses catégories de tickets seront définitivement supprimées. Une soirée qui a déjà des ventes ne peut pas être supprimée.`}
        confirmLabel="Supprimer"
        busyLabel="Suppression..."
        busy={isDeleting}
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <Toast
        open={toast.open}
        variant={toast.variant}
        message={toast.message}
        onClose={closeToast}
      />
    </div>
  );
};

export default Soirees;
