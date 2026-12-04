/**
 * Thème de l'interface : Système / Clair / Sombre.
 *
 * La préférence vit dans localStorage (`actio.theme`) ; le thème résolu est posé en
 * `data-theme` sur <html>, où le bloc sombre d'index.css le lit. « Le terrain est en
 * plein jour » (02-design-ux.md) : le clair reste le défaut, « système » suit l'OS.
 *
 * Chaque application émet `actio:theme` : les graphiques Recharts, qui reçoivent leurs
 * couleurs en props et non en classes, relisent les tokens à ce signal.
 */

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'actio.theme';
export const THEME_EVENT = 'actio:theme';

const prefersDark = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches;

export const getThemePreference = (): ThemePreference => {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    // localStorage indisponible (vue isolée, stockage bloqué) : on suit le système.
    return 'system';
  }
};

export const resolveTheme = (pref: ThemePreference): ResolvedTheme =>
  pref === 'system' ? (prefersDark() ? 'dark' : 'light') : pref;

/** Pose le thème résolu sur <html> et prévient les abonnés (graphiques). */
export const applyTheme = (pref: ThemePreference = getThemePreference()): ResolvedTheme => {
  const resolved = resolveTheme(pref);
  document.documentElement.dataset.theme = resolved;
  window.dispatchEvent(new CustomEvent<ResolvedTheme>(THEME_EVENT, { detail: resolved }));
  return resolved;
};

export const setThemePreference = (pref: ThemePreference): ResolvedTheme => {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Impossible de persister : le choix vaut quand même pour la session en cours.
  }
  return applyTheme(pref);
};

/** À appeler une fois, avant le rendu : applique la préférence et suit l'OS en mode système. */
export const initTheme = (): void => {
  applyTheme();
  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
      if (getThemePreference() === 'system') applyTheme();
    });
  }
};
