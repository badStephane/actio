/**
 * Garde du dimensionnement de la page Nouvelle inscription (U25, reste à solder).
 *
 * Élargir `.page` (1152 -> 1280 -> 1536) n'avait rien donné sur cette page : sa ligne à deux
 * zones était figée à 1080 px (formulaire 720 + gap 24 + panneau 336), soit 408 px de vide dans
 * le conteneur à 1920. Le formulaire garde ses 720 px — c'est une longueur de ligne lisible, et
 * ses champs courts doivent rester courts — et le panneau de session prend le surplus.
 *
 * Le seuil des deux colonnes est une REQUÊTE DE CONTENEUR, pas un palier de fenêtre : la largeur
 * disponible dépend de la sidebar, dans le flux à partir de lg (208 px) et en overlay en dessous.
 * À 1280 px de fenêtre il ne reste que 1024 px de contenu, à 900 px il en reste 852 : un palier
 * `xl:` se déclenche au mauvais moment dans les deux cas.
 *
 * Et surtout : `@container` ne doit JAMAIS atterrir sur `.page`. Un `container-type` crée un bloc
 * englobant pour les descendants en `position: fixed` ; or RegistrationForm rend Toast
 * (`fixed top-4 right-4`) et ConfirmModal (`fixed inset-0`) à l'intérieur de `.page`. L'overlay
 * de la fenêtre modale cesserait alors de couvrir le hublot. Le conteneur enveloppe la seule
 * ligne à deux zones.
 */
import { describe, expect, it } from 'vitest';

type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } }).process;
const fs = nodeProcess.getBuiltinModule('node:fs');

const read = (file: string): string => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

const CSS = read('./index.css');
const FORM = read('./components/RegistrationForm.tsx');
const PANEL = read('./components/SessionPanel.tsx');

describe('dimensionnement de la page Nouvelle inscription', () => {
  it('déclare le seuil des deux zones comme jeton de conteneur (480 + 24 + 336 = 840 px)', () => {
    expect(CSS).toContain('--container-guichet: 53rem;');
  });

  it('enveloppe la ligne à deux zones dans un conteneur, et laisse .page intact', () => {
    expect(FORM).toContain('<div className="@container">');
    expect(FORM).toMatch(/className="page short:py-3"/);
    // Le jour où quelqu'un déplace @container sur .page, Toast et ConfirmModal se cassent.
    expect(CSS).not.toMatch(/\.page \{[^}]*@container/);
    expect(FORM).not.toMatch(/className="page[^"]*@container/);
  });

  it('bascule en deux colonnes sur la largeur du conteneur, pas sur celle de la fenêtre', () => {
    expect(FORM).toContain('flex flex-col @guichet:flex-row @guichet:items-start gap-6');
    expect(FORM).not.toMatch(/xl:flex-row/);
  });

  it('garde le formulaire à 720 px et donne le surplus au panneau de session', () => {
    expect(FORM).toMatch(/<form[^>]*max-w-180/);
    expect(PANEL).toContain('@guichet:w-84 @guichet:grow');
    expect(PANEL).not.toMatch(/xl:w-84/);
  });
});
