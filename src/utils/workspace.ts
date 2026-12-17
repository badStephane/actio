/**
 * Espace de travail : « Inscriptions » ou « Billetterie ».
 *
 * Deux métiers, deux interfaces (décision utilisateur) : la barre latérale ne montre qu'un monde
 * à la fois. Un vendeur à l'entrée d'une soirée n'a pas à avoir le formulaire d'inscription sous
 * le doigt à 2 h du matin, et l'opérateur d'un guichet d'inscription n'a que faire d'une caisse.
 *
 * Le choix vit dans localStorage (`actio.workspace`), comme le thème et pour la même raison : un
 * choix d'affichage perdu est sans gravité, et il appartient au POSTE, pas à la base — deux postes
 * de la même organisation n'ouvrent pas forcément le même monde.
 *
 * Les routes des deux espaces restent toutes montées : basculer change ce qu'on VOIT, pas ce qui
 * existe. Un lien profond vers la caisse continue donc de fonctionner.
 */

export type Workspace = 'inscriptions' | 'billetterie';

export const WORKSPACES: readonly Workspace[] = ['inscriptions', 'billetterie'];

const STORAGE_KEY = 'actio.workspace';
export const WORKSPACE_EVENT = 'actio:workspace';

export const WORKSPACE_LABELS: Record<Workspace, string> = {
  inscriptions: 'Inscriptions',
  billetterie: 'Billetterie',
};

/** Page d'accueil de chaque espace : basculer doit mener quelque part, pas nulle part. */
export const WORKSPACE_HOME: Record<Workspace, string> = {
  inscriptions: '/',
  billetterie: '/soirees',
};

export const isWorkspace = (value: unknown): value is Workspace =>
  value === 'inscriptions' || value === 'billetterie';

/** Défaut : les inscriptions, le métier d'origine — on ne bascule personne sans l'avoir demandé. */
export const getWorkspace = (): Workspace => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isWorkspace(stored) ? stored : 'inscriptions';
  } catch {
    // Stockage indisponible : le défaut vaut pour la session.
    return 'inscriptions';
  }
};

export const setWorkspace = (workspace: Workspace): Workspace => {
  try {
    localStorage.setItem(STORAGE_KEY, workspace);
  } catch {
    // Impossible de persister : le choix vaut quand même pour la session en cours.
  }
  window.dispatchEvent(new CustomEvent<Workspace>(WORKSPACE_EVENT, { detail: workspace }));
  return workspace;
};

/**
 * L'espace auquel appartient une route, pour que la bascule suive un lien profond.
 *
 * `null` = route commune aux deux mondes (historique, vérification d'un reçu) : elle ne bascule
 * personne, sinon un vendeur qui ouvre l'historique se retrouverait dans les inscriptions.
 */
export const workspaceForPath = (path: string): Workspace | null => {
  if (path.startsWith('/soirees') || path.startsWith('/caisse') || path.startsWith('/cloture')) {
    return 'billetterie';
  }
  if (path === '/audit' || path.startsWith('/receipts')) return null;
  return 'inscriptions';
};

/** Abonnement au choix du poste, pour `useSyncExternalStore`. */
export const subscribeWorkspace = (onChange: () => void): (() => void) => {
  window.addEventListener(WORKSPACE_EVENT, onChange);
  return () => window.removeEventListener(WORKSPACE_EVENT, onChange);
};
