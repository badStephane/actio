/**
 * Garde de l'échelle des titres (index.css, .title-1 à .title-4 : 20/18/16/14 px).
 * Un titre qui pose sa taille en direct réintroduit la dérive constatée à l'audit : h3 à la
 * taille du corps de texte, h1 parfois égal à h2, et huit titres de modale répétant la même
 * chaîne. Les classes de niveau gardent la décision d'échelle en un seul endroit.
 *
 * Limite assumée : seuls les className littéraux sont vérifiés. Un titre dont la classe est
 * calculée (`className={...}`) échappe à cette garde.
 */
import { describe, expect, it } from 'vitest';

type NodeFs = {
  readFileSync(path: URL, encoding: 'utf8'): string;
  readdirSync(path: URL, options: { recursive: true; encoding: 'utf8' }): string[];
};
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');

const SRC = new URL('./', import.meta.url);
const CSS = fs.readFileSync(new URL('./index.css', SRC), 'utf8');
const SCREENS = fs
  .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.tsx') && !file.includes('.test.'));

const HEADING = /<h[1-5][^>]*?className="([^"]*)"/g;
const headings = SCREENS.flatMap(file => {
  const source = fs.readFileSync(new URL(file, SRC), 'utf8');
  return [...source.matchAll(HEADING)].map(match => ({ file, classes: match[1] }));
});

describe('échelle des titres', () => {
  it.each(['title-1', 'title-2', 'title-3', 'title-4'])('%s est définie dans index.css', level => {
    expect(CSS).toMatch(new RegExp(`\\.${level}\\s*\\{`));
  });

  it('trouve bien les titres des écrans', () => {
    expect(headings.length).toBeGreaterThan(20);
  });

  it('chaque titre porte un niveau, et un seul', () => {
    const wrong = headings
      .filter(h => (h.classes.match(/\btitle-[1-4]\b/g) ?? []).length !== 1)
      .map(h => `${h.file} : "${h.classes}"`);
    expect(wrong, 'utiliser .title-1 à .title-4').toEqual([]);
  });

  it('aucun titre ne pose sa taille ni sa graisse en direct', () => {
    const wrong = headings
      .filter(h => /\b(text-(xs|sm|base|lg|xl|2xl)|font-(normal|medium|semibold|bold))\b/.test(h.classes))
      .map(h => `${h.file} : "${h.classes}"`);
    expect(wrong, 'la taille et la graisse appartiennent au niveau').toEqual([]);
  });
});
