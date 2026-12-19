import { createContext, useContext } from 'react';
import type { LicenceState } from '../utils/licenceState';
import type { Workspace } from '../utils/workspace';

/**
 * L'état de licence, partagé par l'écran d'offre, les gardes de routes et les Préférences.
 *
 * La politique de PANNE vit ici, pas dans `licenceState` : si la lecture de la base échoue, on
 * n'enferme personne. Une porte payée ne doit pas se refermer à cause d'un défaut de lecture ;
 * c'est l'honnête client qui en pâtirait, et lui seul.
 */
export interface LicenceContextValue {
  state: LicenceState;
  /** Vrai tant que la première lecture n'a pas abouti : on n'affiche ni offre ni contenu. */
  loading: boolean;
  /** Message de la panne de lecture, affiché dans les Préférences — jamais avalé en silence. */
  error: string | null;
  /** `true` aussi en cas de panne de lecture (voir plus haut). */
  isSpaceOpen: (space: Workspace) => boolean;
  /** Relit la base : à appeler après un import de licence. */
  reload: () => Promise<void>;
}

export const LicenceContext = createContext<LicenceContextValue | null>(null);

export const useLicence = (): LicenceContextValue => {
  const ctx = useContext(LicenceContext);
  if (!ctx) throw new Error('useLicence doit être utilisé dans <LicenceProvider>');
  return ctx;
};
