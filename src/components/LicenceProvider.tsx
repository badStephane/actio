import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { bumpClock, loadInstall, loadLicence } from '../utils/licence';
import { licenceState, LicenceState, ratchet, writeLockMessage } from '../utils/licenceState';
import { setWriteLock } from '../utils/writeLock';
import { getWorkspace, setWorkspace, Workspace } from '../utils/workspace';
import { LicenceContext, LicenceContextValue } from './licenceContext';

/**
 * Lit la licence et la naissance de la base une fois, au démarrage, et tient l'état à jour.
 *
 * La lecture se fait APRÈS le déverrouillage (le fournisseur est monté dans `AuthGate`) : la base
 * est chiffrée, il n'y a rien à lire avant.
 *
 * `now` est figé au moment de la lecture. Une session qui dure n'a pas à voir l'essai se terminer
 * sous ses doigts au milieu d'une saisie : le prochain lancement le constatera.
 */

/**
 * Majeure inconnue : on n'a pas réussi à lire la version du binaire.
 *
 * Zéro n'est supérieur à aucune majeure de licence, donc rien ne se ferme — c'est D83 appliqué à
 * la version comme à la lecture de la base : une panne ne punit que le client qui a payé.
 */
const MAJOR_UNKNOWN = 0;

const readAppMajor = async (): Promise<number> => {
  try {
    const major = Number(String(await getVersion()).split('.')[0]);
    return Number.isInteger(major) && major > 0 ? major : MAJOR_UNKNOWN;
  } catch {
    return MAJOR_UNKNOWN;
  }
};

/** Pendant la lecture, on n'ouvre ni ne ferme rien — `loading` empêche d'afficher quoi que ce soit. */
const INITIAL: LicenceState = licenceState({ licence: null, installedAt: null, appMajor: MAJOR_UNKNOWN, now: 0 });

export default function LicenceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LicenceState>(INITIAL);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [licence, install, appMajor] = await Promise.all([loadLicence(), loadInstall(), readAppMajor()]);
      const now = ratchet(Date.now(), install?.clockHighWater ?? 0);
      const next = licenceState({ licence, installedAt: install?.createdAt ?? null, appMajor, now });
      setState(next);
      setWriteLock(writeLockMessage(next));
      setError(null);
      // Le cliquet retient ce que cette session a vu passer. Échouer ici ne doit rien fermer :
      // au pire le cliquet n'avance pas, et la licence reste celle qu'on vient de lire.
      await bumpClock(now).catch(() => undefined);
      // Le poste est peut-être resté sur un espace qu'il n'a pas acheté (le choix vit dans
      // localStorage, la licence dans la base) : on le ramène chez lui plutôt que de l'accueillir
      // par une offre. Seul ce cas déroge au « on ne bascule personne sans l'avoir demandé ».
      const home = next.openSpaces[0];
      if (home && !next.openSpaces.includes(getWorkspace())) setWorkspace(home);
    } catch (err) {
      // D83 : une panne de lecture n'enferme personne. Le verrou reste ouvert, et la panne se dit.
      setWriteLock(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au montage (état de chargement posé avant l'await), même convention que AuthGate
    void reload();
  }, [reload]);

  const isSpaceOpen = useCallback(
    // Une panne de lecture n'est pas un refus : on laisse passer et on le dit dans les Préférences.
    (space: Workspace) => error !== null || state.openSpaces.includes(space),
    [error, state],
  );

  const value = useMemo<LicenceContextValue>(
    () => ({ state, loading, error, isSpaceOpen, reload }),
    [state, loading, error, isSpaceOpen, reload],
  );

  return <LicenceContext.Provider value={value}>{children}</LicenceContext.Provider>;
}
