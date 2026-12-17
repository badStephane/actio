// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

vi.mock('../utils/auth', () => ({
  createInitialPassword: vi.fn(),
  verifyPassword: vi.fn(),
  MIN_PASSWORD_LENGTH: 8,
}));

import PaymentBadge from './PaymentBadge';
import PaymentSegment from './PaymentSegment';
import LockScreen from './LockScreen';
import { PAYMENT_METAS } from './paymentMeta';
import BrandLogo from './BrandLogo';
import { THEME_EVENT } from '../utils/theme';

// Même lecture par fs que semanticColors.test.ts : pas de `types: node` dans tsconfig.app.
// Chemins en texte et non en URL : ce fichier tourne en jsdom, où `import.meta.url` n'est pas
// une URL `file://`, et `fs` refuse une URL qui n'en est pas une.
type NodeFs = {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { recursive: true; encoding: 'utf8' }): string[];
};
type NodeProcess = { cwd(): string; getBuiltinModule(id: string): NodeFs };
const nodeProcess = (globalThis as unknown as { process: NodeProcess }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');
const SRC = `${nodeProcess.cwd()}/src/`;


afterEach(cleanup);

describe('logos de paiement (D25)', () => {
  it('pastille : logo décoratif (alt vide) et libellé texte toujours affiché', () => {
    for (const meta of PAYMENT_METAS) {
      const { container, unmount } = render(<PaymentBadge type={meta.type} />);
      const img = container.querySelector('img');
      expect(img?.getAttribute('alt')).toBe('');
      expect(img?.getAttribute('src')).toBe(meta.logo);
      expect(container.textContent).toContain(meta.label);
      unmount();
    }
  });

  it('Wave : coins arrondis ; segment : nom accessible = libellé seul, coche sur le mode choisi', () => {
    const { container } = render(<PaymentSegment value="wave" onChange={() => undefined} />);
    const waveImg = [...container.querySelectorAll('img')].find(i => i.getAttribute('src') === PAYMENT_METAS[1].logo);
    expect(waveImg?.className).toContain('rounded-xs');
    expect(screen.getByRole('radio', { name: 'Wave' })).toHaveProperty('checked', true);
    expect(screen.getByRole('radio', { name: 'Espèces' })).toHaveProperty('checked', false);
    expect(container.querySelectorAll('img[alt=""]')).toHaveLength(3);
  });
});

describe('marque Actio (D24)', () => {
  it('écran de verrouillage et de création du mot de passe : logo couleur « Actio »', () => {
    const { unmount } = render(<LockScreen mode="unlock" onUnlocked={() => undefined} onForgot={() => undefined} />);
    expect(screen.getByRole('img', { name: 'Actio' }).getAttribute('src')).toMatch(/actio-logo\.svg/);
    unmount();
    render(<LockScreen mode="setup" onUnlocked={() => undefined} onForgot={() => undefined} />);
    expect(screen.getByRole('img', { name: 'Actio' })).toBeTruthy();
  });
});

/*
 * D51 : le lettrage du logo est marine (#192A49). Posé sur un `.panel`, qui vaut #1F2937 en
 * thème sombre, il tombe à 1,03:1 — le mot « Actio » disparaît, seules la coche verte et les
 * arcs bleus restent. Observé sur l'écran de verrouillage, le premier écran de chaque démarrage.
 */
describe('marque Actio et thème sombre (D51)', () => {
  const logoSrc = () => screen.getByRole('img', { name: 'Actio' }).getAttribute('src') ?? '';
  const setTheme = (theme: 'light' | 'dark') => {
    document.documentElement.dataset.theme = theme;
  };

  afterEach(() => {
    delete document.documentElement.dataset.theme;
  });

  it('sans thème posé sur <html>, le logo couleur sert de défaut', () => {
    render(<BrandLogo className="h-9 w-auto" />);
    expect(logoSrc()).toMatch(/actio-logo\.svg/);
  });

  it('en thème sombre, le lettrage blanc remplace le lettrage marine', () => {
    setTheme('dark');
    render(<BrandLogo className="h-9 w-auto" />);
    expect(logoSrc()).toMatch(/actio-logo-dark\.svg/);
  });

  it("bascule de thème pendant l'affichage : le logo suit, sans remontage", () => {
    setTheme('light');
    render(<BrandLogo className="h-9 w-auto" />);
    expect(logoSrc()).toMatch(/actio-logo\.svg/);

    act(() => {
      setTheme('dark');
      window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: 'dark' }));
    });

    expect(logoSrc()).toMatch(/actio-logo-dark\.svg/);
  });

  it('écran de verrouillage en thème sombre : logo à lettrage blanc', () => {
    setTheme('dark');
    render(<LockScreen mode="unlock" onUnlocked={() => undefined} onForgot={() => undefined} />);
    expect(logoSrc()).toMatch(/actio-logo-dark\.svg/);
  });

  it("aucun écran n'importe les SVG de marque en direct, hors la barre latérale toujours marine", () => {
    const ALLOWED = new Set(['App.tsx', 'components/BrandLogo.tsx']);
    const offenders = fs
      .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.tsx') && !file.includes('.test.'))
      .filter(file => !ALLOWED.has(file))
      .filter(file => /assets\/brand\/actio-logo/.test(fs.readFileSync(SRC + file, 'utf8')));

    expect(offenders).toEqual([]);
  });
});
