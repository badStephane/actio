import { useCallback, useState } from 'react';
import { openActioFile } from '../utils/actioFiles';
import { importLicence } from '../utils/licence';
import { useLicence } from './licenceContext';

/**
 * Importer un fichier de licence : choisir, vérifier, enregistrer, relire.
 *
 * Partagé par l'écran d'offre et les Préférences, pour que les deux portes d'entrée refusent
 * exactement de la même façon. La vérification de signature se fait en Rust ; ici on ne fait que
 * traduire son refus en phrase lisible, sans jamais l'avaler.
 */

const DIALOG_TITLE = 'Choisir un fichier de licence Actio';

export interface LicenceImport {
  isImporting: boolean;
  /** Refus de la vérification, ou panne d'enregistrement. */
  error: string | null;
  /** Organisation de la licence qui vient d'être installée, pour l'accusé de réception. */
  installed: string | null;
  run: () => Promise<void>;
}

export const useLicenceImport = (): LicenceImport => {
  const { reload } = useLicence();
  const [isImporting, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installed, setInstalled] = useState<string | null>(null);

  const run = useCallback(async () => {
    setImporting(true);
    setError(null);
    setInstalled(null);
    try {
      const text = await openActioFile(DIALOG_TITLE);
      // Annuler le dialogue n'est pas une erreur : on ne dit rien et on ne change rien.
      if (text === null) return;
      const licence = await importLicence(text);
      setInstalled(licence.organisation);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }, [reload]);

  return { isImporting, error, installed, run };
};
