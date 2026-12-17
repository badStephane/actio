import React, { useEffect, useState } from 'react';
import actioLogo from '../assets/brand/actio-logo.svg';
import actioLogoDark from '../assets/brand/actio-logo-dark.svg';
import { THEME_EVENT, type ResolvedTheme } from '../utils/theme';

/*
 * D51 : logo « Actio » accordé au thème. Les deux fichiers ne diffèrent que par le lettrage —
 * marine #192A49 en clair, blanc en sombre ; la coche verte et les arcs bleus sont identiques.
 * Posé sur un `.panel`, qui vaut #FFFFFF en clair et #1F2937 en sombre, le lettrage marine
 * tombait à 1,03:1 en thème sombre : le mot « Actio » disparaissait.
 *
 * La barre latérale d'App.tsx n'utilise pas ce composant et importe le fichier sombre en direct :
 * elle est en marine brand-900 dans les deux thèmes, donc rien n'y est à arbitrer.
 */

/** Thème réellement posé sur <html> par `applyTheme` ; le clair reste le défaut. */
const appliedTheme = (): ResolvedTheme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

interface BrandLogoProps {
  /** Classes de dimension, par exemple `h-9 w-auto`. */
  className?: string;
}

const BrandLogo: React.FC<BrandLogoProps> = ({ className }) => {
  const [theme, setTheme] = useState<ResolvedTheme>(appliedTheme);

  useEffect(() => {
    const refresh = () => setTheme(appliedTheme());
    // Le thème a pu changer entre le premier rendu et l'abonnement.
    refresh();
    window.addEventListener(THEME_EVENT, refresh);
    return () => window.removeEventListener(THEME_EVENT, refresh);
  }, []);

  return <img src={theme === 'dark' ? actioLogoDark : actioLogo} alt="Actio" className={className} />;
};

export default BrandLogo;
