import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookUser, FileUp, Trash, CircleExclamationPoint, CircleCheckBig } from 'lucide-react';
import {
  countContacts,
  listSources,
  addContactsBulk,
  clearContacts,
  getAllContactDedupKeys,
} from '../utils/contacts';
import {
  parseContactsFile,
  validateContactRows,
  ContactParseResult,
} from '../utils/importContacts';
import ConfirmModal from './ConfirmModal';
import Toast from './Toast';
import { useToast } from './useToast';
import { errorMessage } from './uiFormat';

interface SourceEntry {
  source: string;
  count: number;
}

/** Section « Carnet d'adresses » des Préférences (extraite de PreferencesModal). */
const ContactBookSection: React.FC = () => {
  const [contactCount, setContactCount] = useState<number | null>(null);
  const [sources, setSources] = useState<SourceEntry[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ContactParseResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>(
    () => `Import du ${new Date().toLocaleDateString('fr-FR')}`
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [clearTarget, setClearTarget] = useState<string | 'all' | null>(null);
  const [contactsLoadError, setContactsLoadError] = useState(false);
  const { toast, showToast, closeToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshContacts = useCallback(async () => {
    try {
      const [n, s] = await Promise.all([countContacts(), listSources()]);
      setContactCount(n);
      setSources(s);
      setContactsLoadError(false);
    } catch {
      setContactsLoadError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au montage (état de chargement posé avant l'await), refonte notée hors 2.2.0
    void refreshContacts();
  }, [refreshContacts]);

  const handlePickFile = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPendingFile(file);
    setImportError(null);
    setImportResult(null);
    setImporting(true);
    try {
      const rows = await parseContactsFile(file);
      if (rows.length === 0) {
        setImportError('Le fichier ne contient aucune ligne.');
        setPendingFile(null);
        return;
      }
      const existing = await getAllContactDedupKeys();
      const result = validateContactRows(rows, existing, sourceLabel.trim() || undefined);
      setImportResult(result);
    } catch {
      setImportError("Lecture impossible. Vérifiez que c'est un .xlsx, .csv ou .tsv valide.");
      setPendingFile(null);
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importResult || importResult.valid.length === 0) return;
    setImporting(true);
    try {
      const dataList = importResult.valid.map(r => r.data!).filter(Boolean);
      const inserted = await addContactsBulk(dataList);
      showToast(
        'success',
        `${inserted} contact${inserted > 1 ? 's' : ''} ajouté${inserted > 1 ? 's' : ''} au carnet.`
      );
      setImportResult(null);
      setPendingFile(null);
      await refreshContacts();
    } catch (err) {
      showToast('error', errorMessage(err, 'L\'import des contacts a échoué.'));
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmClear = async () => {
    if (!clearTarget) return;
    const target = clearTarget;
    setClearTarget(null);
    try {
      const removed = await clearContacts(target === 'all' ? undefined : target);
      showToast(
        'success',
        `${removed} contact${removed > 1 ? 's' : ''} supprimé${removed > 1 ? 's' : ''}.`
      );
      await refreshContacts();
    } catch (err) {
      showToast('error', errorMessage(err, 'Erreur lors de la suppression.'));
    }
  };

  const cancelImport = () => {
    setImportResult(null);
    setImportError(null);
    setPendingFile(null);
  };

  return (
    <>
      <div className="border-t border-surface-line-soft pt-4">
        <div className="flex items-center gap-2 mb-1">
          <BookUser className="h-3.5 w-3.5 text-ink-muted" />
          <span className="text-xs font-medium text-ink-soft">Carnet d'adresses</span>
        </div>
        <p className="text-xs text-ink-muted mb-3">
          Source d'autocomplétion utilisée par le formulaire d'inscription. Importez une
          liste pour proposer des suggestions sur Nom, Prénom et Téléphone.
        </p>

        <div className="panel bg-surface-subtle px-3 py-2 mb-3">
          {contactsLoadError && (
            <p role="alert" className="text-xs text-red-700 mb-1">
              Impossible de lire le carnet.{' '}
              <button type="button" onClick={() => void refreshContacts()} className="underline">
                Réessayer
              </button>
            </p>
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink-muted">Total</span>
            <span className="text-sm font-semibold text-ink tabular-nums">
              {contactCount === null ? '…' : contactCount}
            </span>
          </div>
          {sources.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-surface-line-soft pt-2">
              {sources.map(s => (
                <li
                  key={s.source}
                  className="flex items-center justify-between text-xs text-ink-muted"
                >
                  <span className="truncate" title={s.source}>{s.source}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="tabular-nums">{s.count}</span>
                    <button
                      type="button"
                      onClick={() => setClearTarget(s.source)}
                      className="text-ink-muted hover:text-danger"
                      aria-label={`Supprimer ${s.source}`}
                      title="Supprimer cette source"
                    >
                      <Trash className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Import controls */}
        {!importResult && !pendingFile && (
          <>
            <label
              htmlFor="contact-source-label"
              className="block text-xs font-medium text-ink-muted mb-1"
            >
              Étiquette de la source
            </label>
            <input
              id="contact-source-label"
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="Ex. Liste 2024"
              className="input-field mb-2"
            />
            <p className="text-xs text-ink-muted mb-2">
              Format attendu (sans en-tête possible) : <b>N</b>, <b>Nom</b>, <b>Prénom</b>,{' '}
              <b>Adresse</b>, <b>Téléphone</b>, séparés par tabulation, virgule ou Excel.
            </p>

            {importError && (
              <div className="flex items-start gap-2 px-2 py-1.5 mb-2 bg-red-50 border border-red-200 rounded-tight text-xs text-red-700">
                <CircleExclamationPoint className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{importError}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePickFile}
                className="btn btn-primary"
                disabled={importing}
              >
                <FileUp className="h-3.5 w-3.5" />
                {importing ? 'Lecture…' : 'Importer un fichier'}
              </button>
              {(contactCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setClearTarget('all')}
                  className="btn btn-default text-red-600 hover:text-red-700"
                >
                  <Trash className="h-3.5 w-3.5" />
                  Vider le carnet
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
          </>
        )}

        {/* Preview */}
        {importResult && (
          <div className="panel border-accent-muted bg-accent-soft/40 p-3">
            <p className="text-xs font-medium text-ink mb-2">
              Aperçu de l'import {pendingFile && `« ${pendingFile.name} »`}
            </p>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="panel px-2 py-1.5 border-l-2 border-l-emerald-500 bg-surface">
                <div className="text-xs text-emerald-700">À ajouter</div>
                <div className="text-sm font-semibold text-ink tabular-nums">
                  {importResult.valid.length}
                </div>
              </div>
              <div className="panel px-2 py-1.5 border-l-2 border-l-amber-400 bg-surface">
                <div className="text-xs text-amber-700">Doublons</div>
                <div className="text-sm font-semibold text-ink tabular-nums">
                  {importResult.duplicates.length}
                </div>
              </div>
              <div className="panel px-2 py-1.5 border-l-2 border-l-red-500 bg-surface">
                <div className="text-xs text-red-700">Erreurs</div>
                <div className="text-sm font-semibold text-ink tabular-nums">
                  {importResult.invalid.length}
                </div>
              </div>
            </div>

            {importResult.invalid.length > 0 && (
              <details className="text-xs mb-2">
                <summary className="cursor-pointer text-red-700 font-medium">
                  Voir les erreurs ({importResult.invalid.length})
                </summary>
                <ul className="mt-1.5 space-y-0.5 max-h-32 overflow-auto">
                  {importResult.invalid.slice(0, 30).map(r => (
                    <li key={r.rowNumber} className="flex gap-2 text-ink-soft">
                      <span className="text-ink-muted tabular-nums">L.{r.rowNumber}</span>
                      <span>{r.error}</span>
                    </li>
                  ))}
                  {importResult.invalid.length > 30 && (
                    <li className="text-ink-muted italic">…et plus</li>
                  )}
                </ul>
              </details>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelImport}
                className="btn btn-default"
                disabled={importing}
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || importResult.valid.length === 0}
                className="btn btn-primary disabled:opacity-50 disabled:pointer-events-none"
              >
                <CircleCheckBig className="h-3.5 w-3.5" />
                {importing
                  ? 'Import…'
                  : `Ajouter ${importResult.valid.length} contact${importResult.valid.length > 1 ? 's' : ''}`}
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={clearTarget !== null}
        title={clearTarget === 'all' ? 'Vider le carnet d\'adresses' : 'Supprimer cette source'}
        message={
          clearTarget === 'all'
            ? 'Tous les contacts seront supprimés du carnet. Les inscriptions existantes restent intactes.'
            : `Tous les contacts importés sous « ${clearTarget} » seront supprimés.`
        }
        confirmLabel="Supprimer"
        variant="danger"
        onConfirm={handleConfirmClear}
        onCancel={() => setClearTarget(null)}
      />

      <Toast open={toast.open} variant={toast.variant} message={toast.message} onClose={closeToast} />
    </>
  );
};

export default ContactBookSection;
