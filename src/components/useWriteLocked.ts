import { useSyncExternalStore } from 'react';
import { isWriteLocked, subscribeWriteLock } from '../utils/writeLock';

/**
 * Le verrou d'écriture, pour griser un bouton.
 *
 * Il lit la MÊME valeur que la couche données, et non le contexte React : un écran ne peut donc
 * pas afficher « ouvert » pendant que l'enregistrement refuse. Il ne demande pas de fournisseur,
 * ce qui permet de tester un écran de caisse sans monter toute la licence.
 */
export const useWriteLocked = (): boolean => useSyncExternalStore(subscribeWriteLock, isWriteLocked, () => false);
