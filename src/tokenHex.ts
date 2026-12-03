/**
 * Valeurs hex des tokens de `@theme` (index.css), pour les seules API qui ne lisent pas les
 * classes Tailwind : Recharts prend ses couleurs en props (`stroke`, `fill`), pas en className.
 *
 * Partout ailleurs, utiliser les classes (`text-ink-soft`, `bg-cash-fill`…) : un hex écrit à la
 * main ne suivrait pas une redéfinition des tokens. `tokenHex.test.ts` vérifie que chaque entrée
 * vaut toujours le token de même nom dans index.css.
 */
export const TOKEN_HEX = {
  'ink-soft': '#374151',
  'brand-600': '#2563B8',
  'surface-line-soft': '#E5E7EB',
  'cash-fill': '#059669',
  'wave-fill': '#0284C7',
  'om-fill': '#EA580C',
} as const;
