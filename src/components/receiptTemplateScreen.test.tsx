// @vitest-environment jsdom
/**
 * Écran de réglages du reçu (lot 2).
 *
 * Ce que ces tests tiennent, au-delà du rendu :
 * - l'aperçu est le MÊME composant que le ticket imprimé, au gabarit en cours de saisie. Un
 *   aperçu rendu par un balisage parallèle finirait par mentir sur le papier ;
 * - un gabarit abîmé ou illisible en base n'empêche ni d'afficher l'écran ni d'imprimer : il se
 *   signale. Ni silence, ni blocage ;
 * - `@container` ne doit jamais atterrir sur `.page` : un `container-type` crée un bloc englobant
 *   pour les descendants en `position: fixed`, et le Toast de cet écran cesserait d'être ancré
 *   à la fenêtre (même piège que la page Nouvelle inscription).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_RECEIPT_TEMPLATE, ReceiptTemplate } from '../utils/receiptTemplate';

type NodeFs = { readFileSync(path: URL, encoding: 'utf8'): string };
const nodeProcess = globalThis as unknown as { process: { getBuiltinModule(id: string): NodeFs } };
const fs = nodeProcess.process.getBuiltinModule('node:fs');
const read = (file: string): string => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

const store = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
}));

/*
  L'écran porte depuis le lot 3 la barre d'onglets « Vérifier / Gabarit », qui est faite de
  NavLink : sans routeur autour, react-router lève. On le remplace ici plutôt que d'envelopper
  chaque render, parce que les onglets ne sont pas l'objet de ces tests.
*/
vi.mock('react-router', () => ({
  NavLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

vi.mock('../utils/receiptTemplateStore', () => ({
  loadReceiptTemplate: store.load,
  saveReceiptTemplate: store.save,
}));

import ReceiptPrintProvider from './ReceiptPrintProvider';
import ReceiptSettings from '../pages/ReceiptSettings';

const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

const renderScreen = async () => {
  const view = render(
    /*
      ReceiptPrintProvider contient DÉJÀ ReceiptTemplateProvider : un seul enveloppeur suffit,
      et l'écran a besoin des deux depuis qu'il offre l'essai d'impression.
    */
    <ReceiptPrintProvider>
      <ReceiptSettings />
    </ReceiptPrintProvider>
  );
  await waitFor(() => expect(store.load).toHaveBeenCalled());
  return view;
};

const ticket = (): HTMLElement => {
  const found = document.querySelector('.receipt');
  if (!(found instanceof HTMLElement)) throw new Error('aperçu du ticket absent');
  return found;
};

const headerBox = (): HTMLTextAreaElement => screen.getByLabelText('En-tête') as HTMLTextAreaElement;
const button = (name: RegExp | string): HTMLButtonElement =>
  screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  store.load.mockResolvedValue({ template: DEFAULT_RECEIPT_TEMPLATE, problems: [] });
  store.save.mockImplementation((t: ReceiptTemplate) => Promise.resolve(t));
});

afterEach(cleanup);

describe('réglages du reçu', () => {
  it('offre un essai d’impression, en disant qu’il ne compte pas', async () => {
    await renderScreen();

    const essai = screen.getByRole('button', { name: /tester l’impression/i });
    expect(essai).toBeTruthy();
    // Le ton compte : l'opérateur doit savoir que l'essai n'engage rien avant de cliquer.
    expect(document.body.textContent).toMatch(/aucun reçu n’est émis ni compté/i);
  });

  it('charge le gabarit enregistré dans le formulaire et dans l’aperçu', async () => {
    store.load.mockResolvedValue({
      template: { ...DEFAULT_RECEIPT_TEMPLATE, widthMm: 80, headerLines: ['MAIRIE DE DAKAR'] },
      problems: [],
    });
    await renderScreen();
    await waitFor(() => expect(headerBox().value).toBe('MAIRIE DE DAKAR'));
    expect(ticket().style.width).toBe('80mm');
    expect(ticket().textContent).toContain('MAIRIE DE DAKAR');
  });

  it('met l’aperçu à jour à la frappe, avant tout enregistrement', async () => {
    await renderScreen();
    fireEvent.change(headerBox(), { target: { value: 'ASC THIAROYE\nSection football' } });
    expect(ticket().textContent).toContain('ASC THIAROYE');
    expect(ticket().textContent).toContain('Section football');
    expect(store.save).not.toHaveBeenCalled();
  });

  it('borne la saisie tout de suite : l’opérateur voit ce qui tiendra sur le papier', async () => {
    await renderScreen();
    fireEvent.change(headerBox(), { target: { value: 'A'.repeat(60) } });
    expect(headerBox().value).toBe('A'.repeat(32));
  });

  it('change la largeur du papier dans l’aperçu', async () => {
    await renderScreen();
    expect(ticket().style.width).toBe('58mm');
    fireEvent.change(screen.getByLabelText('Largeur du papier'), { target: { value: '80' } });
    expect(ticket().style.width).toBe('80mm');
  });

  it('retire du papier un champ décoché', async () => {
    await renderScreen();
    expect(ticket().textContent).toContain('77 123 45 67');
    fireEvent.click(screen.getByRole('checkbox', { name: /téléphone/i }));
    expect(ticket().textContent).not.toContain('77 123 45 67');
  });

  it('affiche puis retire un logo sans passer par la base', async () => {
    store.load.mockResolvedValue({ template: { ...DEFAULT_RECEIPT_TEMPLATE, logoDataUrl: LOGO }, problems: [] });
    await renderScreen();
    await waitFor(() => expect(ticket().querySelector('.receipt-logo img')).not.toBeNull());
    fireEvent.click(button(/retirer/i));
    expect(ticket().querySelector('.receipt-logo img')).toBeNull();
    expect(store.save).not.toHaveBeenCalled();
  });

  it('enregistre, puis n’offre plus d’enregistrer tant que rien ne change', async () => {
    await renderScreen();
    const saveButton = button('Enregistrer');
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(headerBox(), { target: { value: 'ASC THIAROYE' } });
    expect(saveButton.disabled).toBe(false);
    fireEvent.click(saveButton);

    await waitFor(() => expect(store.save).toHaveBeenCalledTimes(1));
    expect(store.save.mock.calls[0][0].headerLines).toEqual(['ASC THIAROYE']);
    expect(await screen.findByText(/enregistré/i)).toBeTruthy();
    await waitFor(() => expect(saveButton.disabled).toBe(true));
  });

  it('dit pourquoi un enregistrement a échoué, sans perdre la saisie', async () => {
    store.save.mockRejectedValue(new Error('Largeur de papier non prise en charge : 57 mm.'));
    await renderScreen();
    fireEvent.change(headerBox(), { target: { value: 'ASC THIAROYE' } });
    fireEvent.click(button('Enregistrer'));
    expect(await screen.findByText(/57 mm/)).toBeTruthy();
    expect(headerBox().value).toBe('ASC THIAROYE');
  });

  it('signale les champs rétablis par défaut, sans empêcher de régler', async () => {
    store.load.mockResolvedValue({
      template: DEFAULT_RECEIPT_TEMPLATE,
      problems: ['Largeur de papier inconnue (57) : 58 mm appliqué.'],
    });
    await renderScreen();
    expect(await screen.findByText(/Largeur de papier inconnue/)).toBeTruthy();
    expect(ticket()).toBeTruthy();
  });

  it('affiche l’écran même si le gabarit est illisible en base', async () => {
    store.load.mockRejectedValue(new Error('database is locked'));
    await renderScreen();
    expect(await screen.findByText(/database is locked/)).toBeTruthy();
    // L'impression reste possible : l'aperçu montre le gabarit par défaut.
    expect(ticket().style.width).toBe('58mm');
  });

  it('rend l’aperçu avec le composant du ticket imprimé, pas un balisage parallèle', () => {
    const page = read('../pages/ReceiptSettings.tsx');
    expect(page).toContain("import ReceiptTicket from '../components/ReceiptTicket'");
    expect(page).toContain('<ReceiptTicket');
    // Un seul rendu du ticket : si quelqu'un duplique le balisage, ce test tombe.
    expect(page.match(/<ReceiptTicket/g)).toHaveLength(1);
  });

  it('garde @container hors de .page, sinon le Toast cesse d’être ancré', () => {
    const page = read('../pages/ReceiptSettings.tsx');
    expect(page).toContain('<div className="@container">');
    expect(page).not.toMatch(/className="page[^"]*@container/);
    // Le Toast est rendu en dehors du conteneur.
    const containerStart = page.indexOf('<div className="@container">');
    expect(page.indexOf('<Toast')).toBeGreaterThan(containerStart);
    expect(page.indexOf('</div>\n      </div>')).toBeLessThan(page.indexOf('<Toast'));
  });
});
