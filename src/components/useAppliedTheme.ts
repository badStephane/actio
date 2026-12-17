import { useEffect, useState } from 'react';
import { THEME_EVENT, type ResolvedTheme } from '../utils/theme';

/** Thème réellement posé sur <html> par `applyTheme` ; le clair reste le défaut. */
const appliedTheme = (): ResolvedTheme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

/**
 * Thème résolu, pour le peu de choses qui ne peuvent pas passer par un jeton CSS :
 * les ressources vectorielles ou binaires, dont les couleurs vivent dans le fichier
 * (D51 le logo de marque, D53 l'icône espèces).
 *
 * Tout le reste doit utiliser un jeton — `--color-…` bascule tout seul, et
 * darkTheme.test.ts en garde les contrastes.
 */
export const useAppliedTheme = (): ResolvedTheme => {
  const [theme, setTheme] = useState<ResolvedTheme>(appliedTheme);

  useEffect(() => {
    const refresh = () => setTheme(appliedTheme());
    // Le thème a pu changer entre le premier rendu et l'abonnement.
    refresh();
    window.addEventListener(THEME_EVENT, refresh);
    return () => window.removeEventListener(THEME_EVENT, refresh);
  }, []);

  return theme;
};
