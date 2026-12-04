/**
 * Garde du thème sombre, en deux moitiés.
 *
 * COMPLÉTUDE : chaque token de rôle du bloc clair doit être redéfini dans le bloc
 * sombre, et le bloc sombre ne doit rien contenir d'orphelin. Un rôle ajouté sans son
 * pendant sombre resterait clair sans que rien ne le signale — l'écart exact que la
 * couche sémantique existe pour empêcher.
 *
 * CONTRASTE : la palette sombre a été dessinée par le calcul, pas à l'œil. Ce test
 * recalcule les ratios depuis le fichier à chaque exécution : foncer « légèrement »
 * un token fait échouer la cible chiffrée correspondante.
 */
import { describe, expect, it } from 'vitest';

type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const CSS = fs.readFileSync(new URL('./index.css', import.meta.url), 'utf8');

const DARK_BLOCK = CSS.slice(CSS.indexOf(":root[data-theme='dark']"));
const LIGHT_BLOCK = CSS.slice(0, CSS.indexOf(":root[data-theme='dark']"));

const parseVars = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(/(--(?:color|shadow)-[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()])
  );

const light = parseVars(LIGHT_BLOCK);
const dark = parseVars(DARK_BLOCK);

/** Préfixes des tokens de RÔLE (la palette brute gelée — gray, red, brand… — reste statique). */
const ROLE_PREFIXES = [
  'ink', 'surface', 'field-line', 'swatch-', 'fill-neutral', 'accent',
  'danger', 'warning', 'success', 'cash', 'wave', 'om', 'shimmer',
];
/** Rôles volontairement statiques : les remplissages vifs des graphiques. */
const STATIC_ROLES = ['--color-cash-fill', '--color-wave-fill', '--color-om-fill'];

const isRole = (name: string): boolean =>
  name.startsWith('--color-') &&
  ROLE_PREFIXES.some(p => name.slice('--color-'.length).startsWith(p)) &&
  !STATIC_ROLES.includes(name);

describe('thème sombre — complétude', () => {
  it('chaque token de rôle clair a son pendant sombre', () => {
    const missing = Object.keys(light).filter(n => isRole(n) && !(n in dark));
    expect(missing, 'roles restes clairs en theme sombre').toEqual([]);
  });

  it("le bloc sombre n'a pas d'orphelin", () => {
    const orphans = Object.keys(dark).filter(n => n.startsWith('--color-') && !(n in light));
    expect(orphans, 'tokens sombres sans definition claire').toEqual([]);
  });

  it('les cinq élévations sont redéfinies, et color-scheme bascule', () => {
    for (const s of ['card', 'float', 'pop', 'modal', 'screen']) {
      expect(dark[`--shadow-${s}`], `--shadow-${s}`).toBeTruthy();
    }
    expect(LIGHT_BLOCK).toContain('color-scheme: light;');
    expect(DARK_BLOCK).toContain('color-scheme: dark;');
  });
});

/* ---- contraste WCAG ---- */
const lum = (hex: string): number => {
  const h = hex.length === 4 ? '#' + [...hex.slice(1)].map(c => c + c).join('') : hex;
  const f = [1, 3, 5].map(i => {
    const x = parseInt(h.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
};
const ratio = (a: string, b: string): number => {
  const [la, lb] = [lum(a), lum(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const d = (name: string): string => {
  const v = dark[`--color-${name}`];
  expect(v, `--color-${name} absent du bloc sombre`).toMatch(/^#/);
  return v;
};

const TARGETS: [string, string, string, number][] = [
  ['texte principal', 'ink', 'surface', 12],
  ['texte courant', 'ink-soft', 'surface', 7],
  ['texte secondaire (AA)', 'ink-muted', 'surface', 4.5],
  ['texte secondaire sur bandeau', 'ink-muted', 'surface-subtle', 4.5],
  ['texte de substitution (AA)', 'ink-hint', 'surface', 4.5],
  ['bordure de champ (1.4.11)', 'field-line', 'surface', 3],
  ['lien (AA)', 'accent', 'surface', 4.5],
  ['lien fort', 'accent-strong', 'surface', 4.5],
  ['anneau de focus (1.4.11)', 'accent', 'surface', 3],
  ['erreur (AA)', 'danger', 'surface', 4.5],
  ['avertissement (AA)', 'warning', 'surface', 4.5],
  ['succès (AA)', 'success', 'surface', 4.5],
  ['alerte erreur interne', 'danger', 'danger-soft', 4.5],
  ['alerte avertissement interne', 'warning', 'warning-soft', 4.5],
  ['alerte succès interne', 'success', 'success-soft', 4.5],
  ['puce espèces', 'cash-ink', 'cash-soft', 4.5],
  ['puce Wave', 'wave-ink', 'wave-soft', 4.5],
  ['puce Orange Money', 'om-ink', 'om-soft', 4.5],
  ['cartes détachées du fond', 'surface', 'surface-app', 1.15],
  ['filet perceptible', 'surface-line-soft', 'surface', 1.2],
];

describe('thème sombre — contrastes calculés', () => {
  it.each(TARGETS)('%s : %s sur %s ≥ %s:1', (_label, fg, bg, min) => {
    expect(ratio(d(fg), d(bg))).toBeGreaterThanOrEqual(min);
  });

  it('le bouton primaire reste conforme, brand ne bougeant pas', () => {
    expect(ratio('#FFFFFF', light['--color-brand-600'])).toBeGreaterThanOrEqual(4.5);
    expect(dark['--color-brand-600'], 'brand-600 ne doit PAS etre redefini').toBeUndefined();
  });
});
