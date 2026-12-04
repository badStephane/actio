/**
 * Garde de l'échelle des rayons : tight (4 px) < control (6 px) < card (8 px).
 * `rounded-sm` (la même valeur que tight, mais anonyme) ne doit pas revenir dans les
 * écrans : 44 occurrences en ont été converties, dont 28 squelettes dont le rayon vit
 * désormais dans l'utilitaire `skeleton` lui-même.
 *
 * `rounded-full` reste libre : cercles et pastilles sont de la géométrie, pas une échelle.
 * `rounded-xs` (2 px, 1 usage : la plaque de PaymentLogo) reste hors échelle, à nommer
 * le jour où il gagne un deuxième usage.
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

const BANNED: Record<string, string> = {
  'rounded-sm': 'rounded-tight, ou rien sur un squelette (le rayon est dans la classe skeleton)',
  'rounded-md': 'rounded-control',
  'rounded-lg': 'rounded-card',
};

describe('échelle des rayons', () => {
  it.each(Object.entries(BANNED))('%s est remplacée par %s', (banned, role) => {
    const pattern = new RegExp(`\\b${banned}\\b`);
    const guilty = SCREENS.filter(file => pattern.test(fs.readFileSync(new URL(file, SRC), 'utf8')));
    expect(guilty, `${banned} -> ${role}`).toEqual([]);
  });
});
