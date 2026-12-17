import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowLeft, CalendarDays, FileDown, Plus, Ticket } from 'lucide-react';
import { Activity, TicketType } from '../types';
import { getActivityById } from '../utils/activities';
import { archiveTicketType, deleteTicketType, getTicketTypes, unarchiveTicketType } from '../utils/ticketTypes';
import TicketTypeFormModal from '../components/TicketTypeFormModal';
import TicketTypeRow from '../components/TicketTypeRow';
import ConfirmModal from '../components/ConfirmModal';
import LoadError from '../components/LoadError';
import Toast from '../components/Toast';
import { useToast } from '../components/useToast';
import { buildSoireeSheet, soireeFileName } from '../utils/soireeFile';
import { saveActioFile } from '../utils/actioFiles';
import { errorMessage, formatAmount, formatDateShort } from '../components/uiFormat';

/**
 * Les catégories de tickets d'une soirée : ce qu'on règle une fois, avant d'ouvrir la caisse.
 *
 * Les prix changent sans danger en cours de soirée : chaque vente encaissée garde le prix de son
 * instantané gelé (D32). C'est dit à l'écran, sinon personne n'ose y toucher.
 */
const SoireeTickets: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [soiree, setSoiree] = useState<Activity | null>(null);
  const [types, setTypes] = useState<TicketType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TicketType | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<TicketType | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TicketType | null>(null);
  const [exporting, setExporting] = useState(false);
  const { toast, showToast, closeToast } = useToast();

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const [activity, list] = await Promise.all([getActivityById(id), getTicketTypes(id, true)]);
      setSoiree(activity);
      setTypes(list);
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au montage
    void load();
  }, [load]);

  /**
   * Le réglage de la soirée, pour les autres postes (D55).
   *
   * C'est ce qui garantit que les trois entrées vendent le VIP au même prix ET sous le même
   * identifiant : sans cette fiche, chaque poste ressaisit ses catégories et plus rien ne se
   * recolle à la clôture (R13).
   */
  const handleExportSheet = async () => {
    if (!soiree) return;
    setExporting(true);
    try {
      const sheet = buildSoireeSheet(soiree, types);
      const saved = await saveActioFile(
        'Exporter le réglage de la soirée',
        soireeFileName(soiree.name),
        JSON.stringify(sheet, null, 2)
      );
      if (saved) showToast('success', 'Réglage de la soirée enregistré.');
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'export du réglage."));
    } finally {
      setExporting(false);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      if (archiveTarget.archivedAt) {
        await unarchiveTicketType(archiveTarget);
        showToast('success', 'Catégorie réactivée.');
      } else {
        await archiveTicketType(archiveTarget);
        showToast('success', 'Catégorie archivée.');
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
    try {
      await deleteTicketType(deleteTarget);
      showToast('success', 'Catégorie supprimée.');
      await load();
    } catch (error) {
      showToast('error', errorMessage(error, 'Erreur lors de la suppression.'));
    } finally {
      setDeleteTarget(null);
    }
  };

  if (isLoading) {
    return (
      <div className="page">
        <div className="space-y-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="panel h-14 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return <LoadError message="Impossible de charger les catégories." onRetry={() => void load()} />;
  }

  if (!soiree || soiree.kind !== 'billetterie') {
    return (
      <div className="page">
        <div className="panel p-8 text-center text-ink-muted">
          <p className="text-sm">Cette soirée n'existe pas (ou n'est pas une soirée).</p>
          <button onClick={() => navigate('/soirees')} className="btn btn-default mt-3">
            Revenir aux soirées
          </button>
        </div>
      </div>
    );
  }

  const active = types.filter((t) => !t.archivedAt);
  const archived = types.filter((t) => t.archivedAt);

  return (
    <div className="page">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => navigate('/soirees')}
            className="btn-icon text-ink-muted hover:text-ink hover:bg-surface-muted"
            aria-label="Revenir aux soirées"
            title="Revenir aux soirées"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="title-2 truncate">{soiree.name}</h1>
            {soiree.eventDate && (
              <p className="text-sm text-ink-muted inline-flex items-center gap-1 tabular-nums">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {formatDateShort(soiree.eventDate)}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportSheet()}
            className="btn btn-default"
            disabled={exporting || active.length === 0}
            title="Pour régler un autre poste à l'identique"
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            Exporter le réglage
          </button>
          <button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            className="btn btn-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouvelle catégorie
          </button>
        </div>
      </div>

      {active.length === 0 && archived.length === 0 ? (
        <div className="panel p-8 text-center text-ink-muted">
          <Ticket className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
          <p className="text-sm">
            Aucune catégorie. Ajoutez « VIP », « Ordinaire », « Sacré »… avec leur prix : ce sont les
            boutons que la caisse affichera.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {active.length > 0 && (
            <>
              <div className="space-y-2">
                {active.map((t) => (
                  <TicketTypeRow
                    key={t.id}
                    ticketType={t}
                    onEdit={(x) => {
                      setEditing(x);
                      setFormOpen(true);
                    }}
                    onArchive={setArchiveTarget}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
              <div className="panel px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-ink-muted">
                  {active.length} catégorie{active.length > 1 ? 's' : ''} en vente
                </span>
                <span className="text-ink-muted tabular-nums">
                  de {formatAmount(Math.min(...active.map((t) => t.unitPrice)))} à{' '}
                  {formatAmount(Math.max(...active.map((t) => t.unitPrice)))}
                </span>
              </div>
            </>
          )}

          {archived.length > 0 && (
            <div>
              <h2 className="title-4 mb-2 mt-4">Archivées ({archived.length})</h2>
              <div className="space-y-2">
                {archived.map((t) => (
                  <TicketTypeRow
                    key={t.id}
                    ticketType={t}
                    onEdit={(x) => {
                      setEditing(x);
                      setFormOpen(true);
                    }}
                    onArchive={setArchiveTarget}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-sm text-ink-muted mt-4">
        Changer un prix n'altère aucune vente déjà encaissée : chaque ticket imprimé garde le prix
        qui a été annoncé au client.
      </p>

      <TicketTypeFormModal
        open={formOpen}
        ticketType={editing}
        activityId={soiree.id}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          setEditing(null);
          void load();
          showToast('success', 'Catégorie enregistrée.');
        }}
      />

      <ConfirmModal
        open={archiveTarget !== null}
        title={archiveTarget?.archivedAt ? 'Réactiver la catégorie' : 'Archiver la catégorie'}
        message={
          archiveTarget?.archivedAt
            ? `« ${archiveTarget?.label} » reviendra parmi les boutons de la caisse.`
            : `« ${archiveTarget?.label} » sortira des boutons de la caisse. Ses ventes et ses souches restent comptées dans la clôture.`
        }
        confirmLabel={archiveTarget?.archivedAt ? 'Réactiver' : 'Archiver'}
        onConfirm={confirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        title="Supprimer la catégorie"
        message={`« ${deleteTarget?.label} » sera définitivement supprimée, ainsi que sa quantité reçue. Les ventes déjà encaissées ne changent pas. Pour la retirer de la caisse en gardant le compte des souches, archivez-la plutôt.`}
        confirmLabel="Supprimer"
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

export default SoireeTickets;
