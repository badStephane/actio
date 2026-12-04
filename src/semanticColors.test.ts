/**
 * Garde de la couche sémantique des couleurs : une teinte `gray` dont un token porte exactement
 * la même valeur hex ne doit pas revenir dans les écrans. Sans cette garde, redéfinir les tokens
 * pour le thème sombre prévu (02-design-ux.md §256) ne retournerait qu’une partie de l’interface,
 * et l’écart serait invisible en thème clair puisque les valeurs sont identiques.
 */
import { describe, expect, it } from 'vitest';

// Même lecture par fs que designTokens.test.ts : pas de `types: node` dans tsconfig.app,
// le code navigateur ne doit pas voir les globales Node.
type NodeFs = {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
};
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');

const SRC = new URL('./', import.meta.url);
const SCREENS = fs
  .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.tsx') && !file.includes('.test.'));

/** Classe brute interdite -> token(s) de même valeur, par rôle. */
const BANNED: Record<string, string> = {
  'text-gray-600': 'text-ink-muted',
  'text-gray-700': 'text-ink-soft',
  'text-gray-900': 'text-ink',
  'bg-gray-50': 'bg-surface-subtle, ou hover:bg-surface-hover pour un survol',
  'bg-gray-100': 'bg-surface-app, bg-surface-muted, ou hover:bg-surface-muted pour un survol',
  'border-gray-200': 'border-surface-line-soft',
  'divide-gray-200': 'divide-surface-line-soft',
  'border-gray-300': 'border-surface-line',
  'border-gray-500': 'border-field-line pour un contrôle, border-swatch-ring pour une pastille de couleur',
  'border-gray-100': 'border-surface-line-faint',
  'divide-gray-100': 'divide-surface-line-faint',
  'border-gray-900': 'border-swatch-selected',
  'text-brand-600': 'text-accent',
  'text-brand-700': 'text-accent-strong',
  'bg-brand-50': 'bg-accent-soft',
  'bg-brand-100': 'bg-accent-muted',
  'border-brand-100': 'border-accent-muted',
  'border-brand-400': 'border-accent-line',
  'border-brand-500': 'border-accent-line-strong',
  'border-l-brand-400': 'border-l-accent-line',
  'border-l-brand-500': 'border-l-accent-line-strong',
  'ring-brand-600': 'ring-accent',
  'text-gray-500': 'text-ink-muted',
};

const CSS = fs.readFileSync(new URL('./index.css', SRC), 'utf8');
/*
  Tout ce qui suit la fermeture de `@theme` : les couches base, components et utilities.
  Le bloc @theme lui-même DOIT nommer les teintes brutes, puisqu'il les définit.
*/
const CSS_RULES = CSS.slice(CSS.indexOf('@custom-variant')).replace(/\/\*[\s\S]*?\*\//g, '');

describe('index.css : couches base et components en tokens', () => {
  it.each([
    ['utilitaire gray-N', /\b(bg|text|border|ring|divide|placeholder|from|to)-gray-\d+\b/],
    ['var(--color-gray-N)', /var\(\s*--color-gray-\d+/],
    ['bg-white', /\bbg-white\b/],
    ['ring-offset-white', /\bring-offset-white\b/],
  ])('aucune occurrence de %s hors du bloc @theme', (_label, pattern) => {
    expect(CSS_RULES.match(pattern)?.[0]).toBeUndefined();
  });
});

describe('couche sémantique des couleurs', () => {
  it('lit bien les écrans à vérifier', () => {
    expect(SCREENS.length).toBeGreaterThan(40);
  });

  it.each(Object.entries(BANNED))('%s est remplacée par %s', (banned, tokens) => {
    const pattern = new RegExp(`\\b${banned}\\b`);
    const guilty = SCREENS.filter(file => pattern.test(fs.readFileSync(new URL(file, SRC), 'utf8')));
    expect(guilty, `${banned} -> ${tokens}`).toEqual([]);
  });

  /*
    `bg-white` littéral, toléré là où le blanc ne doit PAS suivre le thème :
    PaymentLogo pose une pastille blanche sur un bouton de paiement coloré pour garder le logo
    lisible. Les modificateurs d’opacité (bg-white/10, hover:bg-white/5) sont des voiles sur la
    sidebar brand-900 : en bg-surface/10 ils deviendraient sombre sur sombre.
  */
  const WHITE_EXEMPT = ['components/PaymentLogo.tsx'];

  /*
    La table de pastilles d'Audit suit la convention Tailwind sur ses 10 lignes
    (`bg-<teinte>-100 text-<teinte>-700/800`) ; convertir la seule ligne grise la
    desaccorderait de ses 9 soeurs. Elle releve du chantier des couleurs de statut.
  */
  const AUDIT_BADGE_EXEMPT = ['pages/Audit.tsx'];

  it('text-gray-800 est remplacée par text-ink sur les textes mis en valeur', () => {
    const guilty = SCREENS.filter(
      file => !AUDIT_BADGE_EXEMPT.includes(file) && /\btext-gray-800\b/.test(fs.readFileSync(new URL(file, SRC), 'utf8')),
    );
    expect(guilty, 'text-gray-800 -> text-ink').toEqual([]);
  });

  it('bg-gray-200 est remplacée par un rôle, aplat ou survol', () => {
    const guilty = SCREENS.filter(
      file => !AUDIT_BADGE_EXEMPT.includes(file) && /\bbg-gray-200\b/.test(fs.readFileSync(new URL(file, SRC), 'utf8')),
    );
    expect(guilty, 'bg-gray-200 -> bg-fill-neutral pour un aplat, hover:bg-surface-muted pour un survol').toEqual([]);
  });

  /*
    Statuts : un texte de palette (text-red-700…) ne suit pas le thème et devient
    illisible sur surface sombre. Sauf DANS une paire autonome — `bg-red-100 text-red-700`
    — où le fond reste clair : y convertir le seul texte casserait le contraste à l'envers.
    La règle est donc par ligne, pas par fichier.
  */
  const STATUS_TEXT = /\b(?:hover:)?text-(?:red|amber|emerald)-(?:500|600|700|800|900)\b/;
  const PAIRED_BG = /\bbg-(?:red|amber|emerald|sky|indigo|violet|purple|slate|orange)-\d+/;

  it('un texte de statut hors paire autonome utilise un token thémable', () => {
    const guilty: string[] = [];
    for (const file of SCREENS) {
      fs.readFileSync(new URL(file, SRC), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (!PAIRED_BG.test(line) && STATUS_TEXT.test(line)) guilty.push(`${file}:${i + 1}`);
        });
    }
    expect(guilty, 'text-<teinte>-N -> text-danger / -warning / -success').toEqual([]);
  });

  it('bg-white est remplacée par bg-surface sur les vraies surfaces', () => {
    const guilty = SCREENS.filter(
      file => !WHITE_EXEMPT.includes(file) && /\bbg-white\b(?!\/)/.test(fs.readFileSync(new URL(file, SRC), 'utf8')),
    );
    expect(guilty, 'bg-white -> bg-surface').toEqual([]);
  });
});
