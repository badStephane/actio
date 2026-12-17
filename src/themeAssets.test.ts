/**
 * Garde des RESSOURCES du thème sombre — le pendant de darkTheme.test.ts.
 *
 * darkTheme.test.ts recalcule les contrastes des jetons CSS. Il ne voit pas les fichiers
 * qu'un composant importe : un SVG porte ses couleurs en dur, hors de la couche sémantique.
 * C'est exactement l'angle mort qui a laissé passer D51 — le lettrage marine du logo,
 * posé sur `--color-surface`, tombait de 14,30:1 à 1,03:1 en thème sombre, invisible,
 * sans qu'aucun test ne bronche.
 *
 * Ce fichier déclare chaque ressource de `src/assets` : son encre, les fonds sur lesquels
 * elle est posée, dans quels thèmes, et le ratio exigé. Trois choses sont vérifiées :
 * l'inventaire est complet (une ressource ajoutée force une décision), l'encre déclarée
 * existe vraiment dans le fichier, et le ratio est recalculé depuis index.css à chaque
 * exécution — assombrir un jeton « légèrement » fera échouer la cible chiffrée.
 *
 * Hors périmètre : `public/` (favicon, og-image, icônes d'installation) ne vit pas dans
 * l'interface thémée mais dans le chrome du navigateur et du système.
 */
import { describe, expect, it } from 'vitest';

type NodeFs = {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
};
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');

const ASSETS_DIR = new URL('./assets/', import.meta.url);
const CSS = fs.readFileSync(new URL('./index.css', import.meta.url), 'utf8');

const DARK_AT = CSS.indexOf(":root[data-theme='dark']");
const parseVars = (block: string): Record<string, string> =>
  Object.fromEntries([...block.matchAll(/(--color-[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const LIGHT = parseVars(CSS.slice(0, DARK_AT));
const DARK = parseVars(CSS.slice(DARK_AT));

type Theme = 'light' | 'dark';

/** Les jetons de palette (brand-900…) sont gelés : le bloc sombre ne les redéfinit pas. */
const token = (name: string, theme: Theme): string | undefined =>
  theme === 'dark' ? (DARK[`--color-${name}`] ?? LIGHT[`--color-${name}`]) : LIGHT[`--color-${name}`];

/* Même formule que darkTheme.test.ts — définition W3C figée, volontairement recopiée
   plutôt qu'extraite dans du code de production que l'application n'appellerait jamais. */
const luminance = (hex: string): number => {
  const h = hex.length === 4 ? '#' + [...hex.slice(1)].map(c => c + c).join('') : hex;
  const [r, g, b] = [1, 3, 5].map(i => {
    const x = parseInt(h.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string): number => {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

interface Backdrop {
  /** Jeton de fond, sans le préfixe `--color-` ; sert aussi de libellé quand `color` est donné. */
  token: string;
  /** Fond qui ne vient pas d'un jeton : la pastille de PaymentLogo, blanche dans les deux thèmes. */
  color?: string;
  /** Thèmes dans lesquels la ressource est effectivement posée sur ce fond. */
  themes: ReadonlyArray<Theme>;
}

const backdropColor = (b: Backdrop, theme: Theme): string | undefined => b.color ?? token(b.token, theme);

interface AssetRule {
  /** Couleur qui porte la lisibilité de la ressource. `null` : binaire, non mesurable ici. */
  ink: string | null;
  backdrops: ReadonlyArray<Backdrop>;
  /** Ratio exigé, et la raison du niveau retenu — jamais un chiffre sans justification. */
  min: number;
  why: string;
}

const ASSETS: Record<string, AssetRule> = {
  'brand/actio-logo.svg': {
    ink: '#192A49',
    backdrops: [{ token: 'surface', themes: ['light'] }],
    min: 4.5,
    why: "le lettrage « Actio » est du texte rendu en chemins, pas une icône : seuil de texte",
  },
  'brand/actio-logo-dark.svg': {
    ink: '#FFFFFF',
    backdrops: [
      { token: 'surface', themes: ['dark'] },
      { token: 'brand-900', themes: ['light', 'dark'] },
    ],
    min: 4.5,
    why: 'même lettrage, sur le panneau sombre et sur la barre latérale marine des deux thèmes',
  },
  'payment/especes.svg': {
    ink: '#047857',
    backdrops: [
      { token: 'surface', themes: ['light'] },
      { token: 'cash-soft', themes: ['light'] },
      { token: 'pastille blanche de PaymentLogo', color: '#FFFFFF', themes: ['light', 'dark'] },
    ],
    min: 4.5,
    why:
      "D53 : l'icône est la nôtre, elle a donc une variante sombre. Celle-ci ne sert plus " +
      'que sur fond clair — et sur la pastille, blanche dans les deux thèmes',
  },
  'payment/especes-dark.svg': {
    ink: '#43D9A3',
    backdrops: [
      { token: 'surface', themes: ['dark'] },
      { token: 'cash-soft', themes: ['dark'] },
    ],
    min: 4.5,
    why: "encre reprise de --color-cash sombre : la variante suit la palette, elle n'invente pas une teinte",
  },
  'payment/wave.png': {
    ink: null,
    backdrops: [{ token: 'wave-soft', themes: ['light', 'dark'] }],
    min: 0,
    why:
      "logo de marque tierce, bitmap : l'encre n'est pas lisible depuis le fichier, et un " +
      'logotype est explicitement hors du champ des règles de contraste',
  },
  'payment/orange-money.png': {
    ink: null,
    backdrops: [{ token: 'om-soft', themes: ['light', 'dark'] }],
    min: 0,
    why: 'même raison que Wave : logotype tiers en bitmap',
  },
};

const FILES = fs
  .readdirSync(ASSETS_DIR, { recursive: true, encoding: 'utf8' })
  .filter(file => /\.(svg|png|jpe?g|webp|avif)$/i.test(file));

describe('ressources et thème sombre — inventaire', () => {
  it('chaque fichier de src/assets est déclaré, et aucune déclaration ne survit à son fichier', () => {
    expect([...FILES].sort(), 'ressources non declarees').toEqual(Object.keys(ASSETS).sort());
  });

  it('chaque fond déclaré est un jeton qui existe dans les deux thèmes', () => {
    const unknown = Object.values(ASSETS).flatMap(rule =>
      rule.backdrops
        .filter(b => !b.color)
        .flatMap(b => b.themes.map(theme => ({ name: b.token, theme })))
        .filter(({ name, theme }) => !token(name, theme))
        .map(({ name, theme }) => `--color-${name} (${theme})`)
    );
    expect(unknown, 'jetons de fond inconnus').toEqual([]);
  });

  it("l'encre déclarée existe vraiment dans le fichier SVG", () => {
    const lying = Object.entries(ASSETS)
      .filter(([file, rule]) => rule.ink && file.endsWith('.svg'))
      .filter(([file, rule]) => {
        const svg = fs.readFileSync(new URL(file, ASSETS_DIR), 'utf8');
        return !svg.toUpperCase().includes((rule.ink as string).toUpperCase());
      })
      .map(([file]) => file);
    expect(lying, 'encres declarees absentes du fichier').toEqual([]);
  });
});

describe('ressources et thème sombre — contraste', () => {
  for (const [file, rule] of Object.entries(ASSETS)) {
    if (!rule.ink) continue;
    for (const backdrop of rule.backdrops) {
      for (const theme of backdrop.themes) {
        it(`${file} sur ${backdrop.color ? backdrop.token : '--color-' + backdrop.token} en thème ${theme} >= ${rule.min}:1`, () => {
          const background = backdropColor(backdrop, theme) as string;
          expect(ratio(rule.ink as string, background), rule.why).toBeGreaterThanOrEqual(rule.min);
        });
      }
    }
  }
});
