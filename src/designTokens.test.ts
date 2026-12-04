/**
 * Garde des tokens design après Tailwind 4 (QA P7, 2.2.0) : les valeurs de l'ancien
 * tailwind.config.js (v3) et les hex de la palette v3 portent les contrastes calculés du plan
 * design (02-design-ux.md §2). Une montée de version ou un `@tailwindcss/upgrade` relancé ne doit
 * pas les déplacer sans décision design.
 */
import { describe, expect, it } from 'vitest';

// Vitest ne traite pas le CSS (`index.css?raw` vaut ''). Lecture par fs via getBuiltinModule (Node >= 22.3),
// sans `types: node` dans tsconfig.app : le code navigateur ne doit pas voir les globales Node.
type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const CSS = nodeProcess.getBuiltinModule('node:fs').readFileSync(new URL('./index.css', import.meta.url), 'utf8');

const themeValue = (name: string): string | undefined =>
  CSS.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim().toLowerCase();

// Valeurs exactes de tailwind.config.js sur main (2.1.0-rc.2).
const V3_COLORS: Record<string, string> = {
  'brand-50': '#eef4fb', 'brand-100': '#d9e6f6', 'brand-400': '#6a9dda', 'brand-500': '#4b85cd',
  'brand-600': '#2563b8', 'brand-700': '#1e4f94', 'brand-900': '#192a49',
  // Accent de lecture : memes valeurs que brand en clair, redefinies en sombre.
  'accent': '#2563b8', 'accent-strong': '#1e4f94', 'accent-ink': '#192a49',
  'accent-soft': '#eef4fb', 'accent-muted': '#d9e6f6',
  'accent-line': '#6a9dda', 'accent-line-strong': '#4b85cd',
  'shimmer-a': '#f1f5f9', 'shimmer-b': '#e2e8f0',
  ink: '#111827', 'ink-soft': '#374151', 'ink-muted': '#4b5563',
  surface: '#ffffff', 'surface-app': '#f3f4f6', 'surface-subtle': '#f9fafb', 'surface-line': '#d1d5db',
  cash: '#047857', 'cash-fill': '#059669', 'cash-soft': '#d1fae5', 'cash-ink': '#065f46',
  wave: '#0369a1', 'wave-fill': '#0284c7', 'wave-soft': '#e0f2fe', 'wave-ink': '#075985',
  om: '#c2410c', 'om-fill': '#ea580c', 'om-soft': '#ffedd5', 'om-ink': '#9a3412',
  danger: '#b91c1c', 'danger-soft': '#fef2f2', 'danger-line': '#fca5a5',
  warning: '#92400e', 'warning-soft': '#fffbeb', 'warning-line': '#fcd34d',
  success: '#065f46', 'success-soft': '#ecfdf5', 'success-line': '#6ee7b7',
};

// Teintes v3 dont dépendent les contrastes cités dans le code (m7, U10, boutons, badges).
const V3_PALETTE: Record<string, string> = {
  'gray-200': '#e5e7eb', 'gray-400': '#9ca3af', 'gray-500': '#6b7280', 'gray-600': '#4b5563',
  'amber-700': '#b45309', 'amber-800': '#92400e', 'emerald-700': '#047857', 'emerald-800': '#065f46',
  'red-700': '#b91c1c', 'red-800': '#991b1b', 'slate-300': '#cbd5e1',
};

describe('tokens design en Tailwind 4 (2.2.0)', () => {
  it.each(Object.entries(V3_COLORS))('couleur %s = %s, comme en v3', (name, hex) => {
    expect(themeValue(`color-${name}`)).toBe(hex);
  });

  it.each(Object.entries(V3_PALETTE))('palette v3 figée : %s = %s (pas l’oklch v4)', (name, hex) => {
    expect(themeValue(`color-${name}`)).toBe(hex);
  });

  it('rôles d’interaction figés sur les teintes v3 dont ils héritent', () => {
    expect(themeValue('color-surface-hover')).toBe('#f9fafb'); // gray-50
    expect(themeValue('color-surface-muted')).toBe('#f3f4f6'); // gray-100
    expect(themeValue('color-surface-pressed')).toBe('#e5e7eb'); // gray-200
    expect(themeValue('color-surface-line-soft')).toBe('#e5e7eb'); // gray-200
    expect(themeValue('color-surface-line-faint')).toBe('#f3f4f6'); // gray-100, filet ténu
    expect(themeValue('color-surface-line-strong')).toBe('#9ca3af'); // gray-400
    expect(themeValue('color-field-line')).toBe('#6b7280'); // gray-500, 4,8:1 (U10)
    expect(themeValue('color-swatch-ring')).toBe('#6b7280'); // gray-500, cerclage de pastille
    expect(themeValue('color-swatch-selected')).toBe('#111827'); // gray-900, pastille sélectionnée
    expect(themeValue('color-fill-neutral')).toBe('#e5e7eb'); // gray-200, aplat neutre
    expect(themeValue('color-ink-hover')).toBe('#1f2937'); // gray-800
    expect(themeValue('color-ink-hint')).toBe('#6b7280'); // gray-500
    expect(themeValue('color-ink-faint')).toBe('#9ca3af'); // gray-400
  });

  it('rayons, ombres, hauteurs de contrôle et durées identiques à la v3', () => {
    expect(themeValue('radius-control')).toBe('6px');
    expect(themeValue('radius-card')).toBe('8px');
    expect(themeValue('shadow-card')).toBe('0 1px 2px 0 rgb(17 24 39 / 0.06)');
    expect(themeValue('shadow-pop')).toBe('0 10px 30px -5px rgb(17 24 39 / 0.25)');
    expect(themeValue('height-control')).toBe('2.25rem');
    expect(themeValue('height-control-lg')).toBe('2.75rem');
    expect(themeValue('transition-duration-fast')).toBe('120ms');
    expect(themeValue('transition-duration-base')).toBe('200ms');
  });

  it('variante short: = écrans bas (max-height 699px), sources limitées à index.html et src', () => {
    expect(CSS).toContain('@custom-variant short (@media (max-height: 699px));');
    expect(CSS).toMatch(/@import 'tailwindcss' source\(none\);/);
    expect(CSS).toContain("@source '../index.html';");
    expect(CSS).toContain("@source '../src';");
  });

  it('anneau de focus U23 et compatibilité v3 (filet par défaut, curseur main) conservés', () => {
    expect(CSS).toMatch(/\*:focus-visible \{\s*@apply outline-hidden ring-2 ring-accent ring-offset-2 ring-offset-surface;/);
    expect(CSS).toContain('border-color: var(--color-surface-line-soft, currentcolor);');
    // Textes de substitution : valeur conforme WCAG AA des la couche base (4,83:1).
    expect(CSS).toContain('color: var(--color-ink-hint);');
    // Largeur de page echelonnee : 1152 -> 1280 (xl) -> 1536 (2xl), jamais plus.
    expect(CSS).toContain('@apply w-full max-w-6xl xl:max-w-7xl 2xl:max-w-[96rem] px-6 py-5;');
    // Échelle d'élévation : chaque rôle gelé à la valeur brute qu'il remplace.
    expect(CSS).toContain('--shadow-float: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1);');
    expect(CSS).toContain('--shadow-modal: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1);');
    expect(CSS).toContain('--shadow-screen: 0 25px 50px -12px rgb(0 0 0 / 0.25);');
    // Échelle des rayons : tight (4) < control (6) < card (8).
    expect(CSS).toContain('--radius-tight: 4px;');
    expect(CSS).not.toContain('color: var(--color-ink-faint);');
    expect(CSS).toMatch(/button:not\(:disabled\),\s*\[role='button'\]:not\(:disabled\) \{\s*cursor: pointer;/);
  });
});
