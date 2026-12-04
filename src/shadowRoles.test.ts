/**
 * Garde de l'échelle d'élévation : une ombre utilitaire Tailwind dont un rôle porte
 * exactement la même valeur ne doit pas revenir dans les écrans. Même raison que la
 * garde des couleurs : un thème sombre réglera les élévations en redéfinissant les
 * tokens, et une ombre brute resterait en arrière sans que rien ne le signale.
 *
 * `hover:shadow-xs` (2 occurrences, cartes cliquables) est hors échelle : quasi
 * identique au shadow-card déjà posé dessous, candidat à la suppression, pas à un rôle.
 */
import { describe, expect, it } from 'vitest';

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

/** Ombre brute interdite -> rôle de même valeur. */
const BANNED: Record<string, string> = {
  'shadow-lg': 'shadow-float (notification flottante)',
  'shadow-xl': 'shadow-modal (modale centrée)',
  'shadow-2xl': 'shadow-screen (écran bloquant)',
};

describe("échelle d'élévation", () => {
  it.each(Object.entries(BANNED))('%s est remplacée par %s', (banned, role) => {
    const pattern = new RegExp(`\\b${banned}\\b`);
    const guilty = SCREENS.filter(file => pattern.test(fs.readFileSync(new URL(file, SRC), 'utf8')));
    expect(guilty, `${banned} -> ${role}`).toEqual([]);
  });
});
