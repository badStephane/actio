import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Ban, FileDown, FileUp, Store, Ticket } from 'lucide-react';
import { Activity, TicketType } from '../types';
import { getActivities } from '../utils/activities';
import { getTicketTypes } from '../utils/ticketTypes';
import { CashPost, loadCashPost } from '../utils/cashPost';
import { listAllSales, PaymentType, Sale } from '../utils/sales';
import { Closure, summarizeSales } from '../utils/closure';
import { exportClosureToExcel } from '../utils/closureExport';
import { buildClosureSheet, parseClosureSheet, sheetFileName } from '../utils/closureFile';
import { openActioFile, saveActioFile } from '../utils/actioFiles';
import {
  deleteImportedClosure,
  getImportedClosures,
  ImportedClosure,
  saveImportedClosure,
} from '../utils/importedClosures';
import { consolidate } from '../utils/consolidation';
import ConsolidationPanel from '../components/ConsolidationPanel';
import LoadError from '../components/LoadError';
import Toast from '../components/Toast';
import { useToast } from '../components/useToast';
import { errorMessage, formatAmount } from '../components/uiFormat';
import { paymentLabel } from '../components/paymentMeta';

const PAYMENTS: readonly PaymentType[] = ['cash', 'wave', 'orange_money'];

/**
 * La clôture du poste : la réponse à « combien la personne doit-elle remettre ? ».
 *
 * L'écran est rangé dans l'ordre où on recompte à 4 h du matin : d'abord le montant à remettre, en
 * très gros, parce que c'est le seul chiffre qu'on va compter en billets ; puis le détail par
 * catégorie ; puis les modes de paiement ; puis les souches, qui disent ce qui doit rester en main.
 *
 * Tout est recalculé à chaque ouverture depuis les ventes : rien n'est stocké, donc rien ne peut
 * diverger. Les ventes annulées sont exclues des totaux et affichées à part.
 */
const Cloture: React.FC = () => {
  const [post, setPost] = useState<CashPost | null>(null);
  const [soirees, setSoirees] = useState<Activity[]>([]);
  const [soireeId, setSoireeId] = useState('');
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [closure, setClosure] = useState<Closure | null>(null);
  const [imported, setImported] = useState<ImportedClosure[]>([]);
  const [busy, setBusy] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { toast, showToast, closeToast } = useToast();

  const soiree = soirees.find((s) => s.id === soireeId) ?? null;

  const loadBase = useCallback(async () => {
    setLoadError(false);
    try {
      // Archivées comprises : on clôture souvent le lendemain, une fois la soirée rangée.
      const [loadedPost, list] = await Promise.all([loadCashPost(), getActivities(true, 'billetterie')]);
      setPost(loadedPost);
      setSoirees(list);
      setSoireeId((current) => (list.some((s) => s.id === current) ? current : (list[0]?.id ?? '')));
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadClosure = useCallback(async (id: string) => {
    if (!id) {
      setClosure(null);
      return;
    }
    const [types, all, sheets] = await Promise.all([
      getTicketTypes(id, true),
      listAllSales(id),
      getImportedClosures(id),
    ]);
    setTicketTypes(types);
    setSales(all);
    setClosure(summarizeSales(all, types));
    setImported(sheets);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au montage
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- recalcul quand la soirée change
    void loadClosure(soireeId).catch(() => setLoadError(true));
  }, [soireeId, loadClosure]);

  /** La fiche de ce poste, pour la clé USB qui fera le tour des entrées (D55). */
  const handleExportSheet = async () => {
    if (!closure || !soiree || !post) return;
    setBusy(true);
    try {
      const sheet = buildClosureSheet(closure, soiree, post, Date.now());
      const saved = await saveActioFile(
        'Exporter la fiche de clôture',
        sheetFileName(post.code, soiree.eventDate),
        JSON.stringify(sheet, null, 2)
      );
      if (saved) showToast('success', `Fiche du poste ${post.code} enregistrée.`);
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'export de la fiche."));
    } finally {
      setBusy(false);
    }
  };

  /** La fiche d'un autre poste : lue, vérifiée, rangée — jamais ses ventes (D57). */
  const handleImportSheet = async () => {
    if (!post || !soiree) return;
    setBusy(true);
    try {
      const raw = await openActioFile("Importer la fiche d'un autre poste");
      if (raw === null) return;
      const sheet = parseClosureSheet(raw);
      if (sheet.activityId !== soiree.id) {
        showToast(
          'error',
          `Cette fiche est celle de « ${sheet.activityName} », pas de « ${soiree.name} ». Ouvrez la bonne soirée avant de l'importer.`
        );
        return;
      }
      await saveImportedClosure(sheet, post.code);
      await loadClosure(soireeId);
      showToast('success', `Clôture du poste ${sheet.postCode} importée.`);
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'import de la fiche."));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveImported = async (postCode: string) => {
    setBusy(true);
    try {
      await deleteImportedClosure(postCode, soireeId);
      await loadClosure(soireeId);
      showToast('success', `Fiche du poste ${postCode} retirée.`);
    } catch (error) {
      showToast('error', errorMessage(error, 'Erreur lors du retrait de la fiche.'));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    if (!closure || !soiree || !post) return;
    try {
      exportClosureToExcel(closure, sales, soiree.name, post.code);
      showToast('success', 'Classeur de clôture enregistré.');
    } catch (error) {
      showToast('error', errorMessage(error, "Erreur lors de l'export."));
    }
  };

  if (isLoading) {
    return (
      <div className="page">
        <div className="space-y-2" aria-hidden="true">
          <div className="panel h-10 animate-pulse" />
          <div className="panel h-32 animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return <LoadError message="Impossible de calculer la clôture." onRetry={() => void loadBase()} />;
  }

  if (soirees.length === 0 || !closure || !soiree) {
    return (
      <div className="page">
        <div className="panel p-8 text-center text-ink-muted">
          <Ticket className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
          <p className="text-sm">Aucune soirée à clôturer.</p>
          <Link to="/soirees" className="btn btn-primary mt-3">
            Créer une soirée
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <label htmlFor="cloture-soiree" className="sr-only">
          Soirée clôturée
        </label>
        <select
          id="cloture-soiree"
          value={soireeId}
          onChange={(e) => setSoireeId(e.target.value)}
          className="input-field w-auto min-w-48"
        >
          {soirees.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        {post && (
          <span className="text-sm text-ink-muted inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
            Poste {post.code}
            {post.label ? ` · ${post.label}` : ''}
          </span>
        )}

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={() => void handleImportSheet()}
            className="btn btn-default"
            disabled={busy || !post}
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            Importer une fiche
          </button>
          <button
            type="button"
            onClick={() => void handleExportSheet()}
            className="btn btn-default"
            disabled={busy || !post || closure.saleCount === 0}
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            Fiche du poste
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="btn btn-primary"
            disabled={busy || !post || closure.saleCount === 0}
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            Exporter en Excel
          </button>
        </div>
      </div>

      {/* Le chiffre qu'on vient chercher : les espèces à remettre, et rien d'autre (D56). */}
      <div className="panel p-4 mb-3">
        <p className="text-sm font-semibold text-ink-soft">À REMETTRE EN ESPÈCES</p>
        <p className="text-4xl font-extrabold text-ink tabular-nums mt-1">{formatAmount(closure.cashToRemit)}</p>
        <p className="text-sm text-ink-muted mt-1">
          Wave et Orange Money sont déjà chez l'opérateur : ils ne se remettent pas de la main à la main.
        </p>
      </div>

      {post && imported.length > 0 && (
        <ConsolidationPanel
          consolidation={consolidate(closure, post, imported, soiree.id)}
          imported={imported}
          busy={busy}
          onRemove={(postCode) => void handleRemoveImported(postCode)}
        />
      )}

      <section className="panel p-4 mb-3">
        <h2 className="title-4 mb-2">{imported.length > 0 ? 'Ce poste' : 'Tickets vendus'}</h2>
        {closure.lines.length === 0 ? (
          <p className="text-sm text-ink-muted">Aucune vente sur ce poste pour cette soirée.</p>
        ) : (
          <>
            <ul className="space-y-1">
              {closure.lines.map((line) => (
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
            <div className="border-t border-surface-line-soft mt-2 pt-2 flex flex-wrap items-baseline justify-between gap-2">
              {/* Une seule phrase, un seul nœud de texte : un lecteur d'écran la lit d'un trait,
                  et elle se copie telle quelle dans un message au trésorier. */}
              <span className="text-sm font-semibold text-ink-soft tabular-nums">
                {`TOTAL · ${closure.ticketCount} ticket(s) · ${closure.saleCount} vente(s)`}
              </span>
              <span className="text-xl font-extrabold text-ink tabular-nums">{formatAmount(closure.total)}</span>
            </div>
          </>
        )}
      </section>

      <section className="panel p-4 mb-3">
        <h2 className="title-4 mb-2">Par mode de paiement</h2>
        <ul className="space-y-1">
          {PAYMENTS.map((payment) => (
            <li key={payment} className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-ink">{paymentLabel(payment)}</span>
              <span className="text-ink font-semibold tabular-nums">{formatAmount(closure.byPayment[payment])}</span>
            </li>
          ))}
        </ul>
      </section>

      {closure.stock.length > 0 && (
        <section className="panel p-4 mb-3">
          <h2 className="title-4 mb-2">Souches</h2>
          <ul className="space-y-1">
            {closure.stock.map((stock) => (
              <li key={stock.ticketTypeId} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="text-ink tabular-nums">
                  {`${stock.label} · ${stock.sold} vendu(s) sur ${stock.receivedQty}`}
                </span>
                <span
                  className={`font-semibold tabular-nums ${stock.remaining < 0 ? 'text-danger' : 'text-ink'}`}
                >
                  {stock.remaining} en main
                </span>
              </li>
            ))}
          </ul>
          {closure.stock.some((s) => s.remaining < 0) && (
            <p className="text-sm text-danger mt-2">
              Plus de tickets vendus que reçus : vérifiez la quantité saisie dans les catégories, ou un
              bloc de tickets oublié à l'inventaire.
            </p>
          )}
        </section>
      )}

      {closure.voidedCount > 0 && (
        <section className="panel p-4">
          <h2 className="title-4 mb-2 inline-flex items-center gap-2">
            <Ban className="h-4 w-4 text-danger" aria-hidden="true" />
            Annulations
          </h2>
          <p className="text-sm text-ink-muted tabular-nums">
            {`${closure.voidedCount} vente(s) annulée(s), ${formatAmount(closure.voidedTotal)} hors totaux.`}{' '}
            Leurs motifs sont dans l'onglet « Ventes » du classeur et dans l'Historique.
          </p>
        </section>
      )}

      {ticketTypes.length === 0 && (
        <p className="text-sm text-ink-muted mt-3">
          Cette soirée n'a aucune catégorie réglée : seuls les tickets déjà vendus sont comptés.
        </p>
      )}

      <Toast open={toast.open} variant={toast.variant} message={toast.message} onClose={closeToast} />
    </div>
  );
};

export default Cloture;
