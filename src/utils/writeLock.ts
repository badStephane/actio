/**
 * Le verrou d'écriture : ce qui ferme la saisie quand la licence ne la couvre plus (D71).
 *
 * **Pourquoi ici et pas sur les boutons.** Griser un bouton se voit ; l'oublier ne se voit pas.
 * Le jour où quelqu'un ajoute un écran de saisie, il ne pensera pas au verrou — mais il appellera
 * forcément la couche données. C'est donc là que la porte se ferme, et les boutons grisés ne sont
 * qu'une politesse pour éviter de remplir un formulaire pour rien.
 *
 * **Ce qui reste ouvert, et pourquoi.** La lecture, l'export, la réimpression, la sauvegarde, le
 * mot de passe, les réglages et l'import de licence. Les données appartiennent au client (H2) :
 * un poste qui ne peut plus encaisser doit encore pouvoir sortir la clôture de la veille, sinon
 * un défaut de paiement prend son argent en otage.
 *
 * **Un trou assumé.** Ce verrou vit en mémoire, dans un binaire local que rien n'empêche de
 * modifier (H5). Il n'arrête pas un adversaire ; il tient la promesse commerciale face à un
 * client honnête, qui est le seul cas qui existe vraiment.
 */

/**
 * Exception volontairement mutable : un seul état pour toute l'application, posé par
 * `LicenceProvider` à chaque lecture de la licence. Même patron que `demoLicence`.
 */
const lock: { message: string | null } = { message: null };

/**
 * Les écrans qui grisent un bouton doivent suivre le verrou, pas une copie périmée : sans cet
 * événement, importer une licence en plein panier laisserait « Encaisser » gris jusqu'au
 * prochain changement d'écran. Même patron que la bascule d'espace (`WORKSPACE_EVENT`).
 */
export const WRITE_LOCK_EVENT = 'actio:write-lock';

/** `null` = l'écriture est ouverte. Sinon, la phrase à montrer, qui dit déjà quoi faire. */
export const setWriteLock = (message: string | null): void => {
  if (lock.message === message) return;
  lock.message = message;
  // La couche données s'utilise aussi hors navigateur (tests sur le schéma réel) : pas de window.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(WRITE_LOCK_EVENT));
};

/** Abonnement au verrou, pour `useSyncExternalStore`. */
export const subscribeWriteLock = (onChange: () => void): (() => void) => {
  window.addEventListener(WRITE_LOCK_EVENT, onChange);
  return () => window.removeEventListener(WRITE_LOCK_EVENT, onChange);
};

export const isWriteLocked = (): boolean => lock.message !== null;

/**
 * À appeler en PREMIÈRE ligne de toute écriture métier. Lève avec la phrase du verrou : les
 * écrans l'affichent telle quelle, personne n'a à la réinventer.
 */
export const assertWritable = (): void => {
  if (lock.message !== null) throw new Error(lock.message);
};
