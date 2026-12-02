/**
 * Garde des hex recopiés en JS : déplacer un token dans index.css laisserait sinon les
 * graphiques sur l'ancienne couleur, sans qu'aucun test ni le typage ne le signale.
 */
import { describe, expect, it } from 'vitest';
import { TOKEN_HEX } from './tokenHex';

// Même lecture par fs que designTokens.test.ts : Vitest ne traite pas le CSS, et tsconfig.app
// n'expose pas les globales Node au code navigateur.
type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const CSS = nodeProcess.getBuiltinModule('node:fs').readFileSync(new URL('./index.css', import.meta.url), 'utf8');

const themeValue = (token: string): string | undefined =>
  CSS.match(new RegExp(`--color-${token}:\\s*([^;]+);`))?.[1].trim().toLowerCase();

describe('hex des tokens passés à Recharts', () => {
  it.each(Object.entries(TOKEN_HEX))('%s = %s, même valeur que le token dans index.css', (token, hex) => {
    expect(themeValue(token)).toBe(hex.toLowerCase());
  });
});
