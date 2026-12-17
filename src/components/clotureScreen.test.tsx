// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { Activity, TicketType } from '../types';
import type { Sale } from '../utils/sales';

/**
 * L'écran de clôture (lot D) : la réponse à « combien la personne doit-elle remettre ? ».
 * Ce qui est vérifié, c'est l'ordre de lecture à 4 h du matin et l'exactitude du chiffre remis.
 */
const SOIREE: Activity = {
  id: 'soiree-1',
  name: 'Nouvel An',
  color: '#2563B8',
  kind: 'billetterie',
  eventDate: '2027-12-31',
  createdAt: 1,
};

const TYPES: TicketType[] = [
  { id: 't-vip', activityId: 'soiree-1', label: 'VIP', unitPrice: 10000, color: '#a855f7', sortOrder: 0, receivedQty: 50, createdAt: 1 },
  { id: 't-ord', activityId: 'soiree-1', label: 'Ordinaire', unitPrice: 2000, color: '#16a34a', sortOrder: 1, createdAt: 2 },
];

const saleOf = (overrides: Partial<Sale> = {}): Sale => ({
  id: 'v1',
  number: 1,
  postCode: 'E1',
  activityId: 'soiree-1',
  snapshot: {
    kind: 'sale',
    activityName: 'Nouvel An',
    lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2 }],
  },
  paymentType: 'cash',
  total: 20000,
  soldAt: 1,
  printCount: 1,
  voidedAt: null,
  voidReason: null,
  ...overrides,
});

const state = vi.hoisted(() => ({
  post: { code: 'E1', label: 'Koffi' } as { code: string; label: string } | null,
  soirees: [] as Activity[],
  types: [] as TicketType[],
  sales: [] as Sale[],
  exported: [] as unknown[],
  imported: [] as unknown[],
  savedSheets: [] as unknown[],
  removed: [] as string[],
  written: [] as { name: string; contents: string }[],
  fileToOpen: null as string | null,
}));

vi.mock('../utils/activities', () => ({ getActivities: async () => state.soirees }));
vi.mock('../utils/ticketTypes', () => ({ getTicketTypes: async () => state.types }));
vi.mock('../utils/cashPost', async (importOriginal) => {
  // Mock PARTIEL : la lecture d'une fiche se sert de `isPostCode` pour valider le code du poste.
  const actual = await importOriginal<typeof import('../utils/cashPost')>();
  return { ...actual, loadCashPost: async () => state.post };
});
vi.mock('../utils/sales', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/sales')>();
  return { ...actual, listAllSales: async () => state.sales };
});
vi.mock('../utils/importedClosures', () => ({
  getImportedClosures: async () => state.imported,
  saveImportedClosure: async (sheet: unknown) => {
    state.savedSheets.push(sheet);
    return { postCode: 'E2', activityId: 'soiree-1', sheet, importedAt: 3 };
  },
  deleteImportedClosure: async (postCode: string) => {
    state.removed.push(postCode);
  },
}));
vi.mock('../utils/actioFiles', () => ({
  saveActioFile: async (_title: string, name: string, contents: string) => {
    state.written.push({ name, contents });
    return true;
  },
  openActioFile: async () => state.fileToOpen,
}));
vi.mock('../utils/closureExport', () => ({
  exportClosureToExcel: (...args: unknown[]) => {
    state.exported.push(args);
  },
}));

import Cloture from '../pages/Cloture';

/** Le panneau de tête : le seul chiffre qu'on comptera en billets. */
const remitPanel = async (): Promise<HTMLElement> => {
  const title = await screen.findByText('À REMETTRE EN ESPÈCES');
  return title.parentElement as HTMLElement;
};

/** Le panneau d'une section, retrouvé par son titre. */
const sectionOf = (title: string): HTMLElement =>
  screen.getByRole('heading', { name: new RegExp(title) }).parentElement as HTMLElement;

const renderCloture = () =>
  render(
    <MemoryRouter>
      <Cloture />
    </MemoryRouter>
  );

beforeEach(() => {
  state.post = { code: 'E1', label: 'Koffi' };
  state.soirees = [SOIREE];
  state.types = TYPES;
  state.sales = [];
  state.exported = [];
  state.imported = [];
  state.savedSheets = [];
  state.removed = [];
  state.written = [];
  state.fileToOpen = null;
});
afterEach(cleanup);

/** Une fiche telle qu'un autre poste l'exporterait. */
const otherPostSheet = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'actio.cloture',
    version: 1,
    postCode: 'E2',
    postLabel: 'Awa',
    activityId: 'soiree-1',
    activityName: 'Nouvel An',
    closedAt: 2,
    lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 3, revenue: 30000 }],
    stock: [],
    ticketCount: 3,
    total: 30000,
    byPayment: { cash: 30000, wave: 0, orange_money: 0 },
    cashToRemit: 30000,
    saleCount: 2,
    voidedCount: 0,
    voidedTotal: 0,
    ...overrides,
  });

describe('Clôture du poste', () => {
  it('met les espèces à remettre en tête, et seulement les espèces', async () => {
    state.sales = [
      saleOf({ paymentType: 'cash', total: 20000 }),
      saleOf({ id: 'v2', number: 2, paymentType: 'wave', total: 10000 }),
    ];
    renderCloture();

    const panel = await remitPanel();
    // 20 000 F en espèces, et pas 30 000 : le Wave est déjà chez l'opérateur.
    expect(within(panel).getByText(/^20\s000 F$/)).toBeTruthy();
    expect(within(panel).getByText(/ne se remettent pas de la main à la main/)).toBeTruthy();

    const payments = sectionOf('Par mode de paiement');
    expect(within(payments).getByText(/^10\s000 F$/)).toBeTruthy();
  });

  it('détaille les catégories, les totaux et les modes de paiement', async () => {
    state.sales = [
      saleOf({
        snapshot: {
          kind: 'sale',
          activityName: 'Nouvel An',
          lines: [
            { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2 },
            { ticketTypeId: 't-ord', label: 'Ordinaire', unitPrice: 2000, quantity: 4 },
          ],
        },
        total: 28000,
      }),
    ];
    renderCloture();

    expect(await screen.findByText(/× VIP/)).toBeTruthy();
    const sold = sectionOf('Tickets vendus');
    expect(within(sold).getByText(/6 ticket\(s\)/)).toBeTruthy();
    expect(within(sold).getByText(/^20\s000 F$/)).toBeTruthy();
    expect(within(sold).getByText(/^8\s000 F$/)).toBeTruthy();
    expect(within(sold).getByText(/^28\s000 F$/)).toBeTruthy();
  });

  it('exclut les annulations des totaux et les chiffre à part', async () => {
    state.sales = [
      saleOf({ total: 20000 }),
      saleOf({ id: 'v2', number: 2, total: 20000, voidedAt: 2, voidReason: 'Mauvaise catégorie' }),
    ];
    renderCloture();

    expect(await screen.findByText(/1 vente\(s\) annulée\(s\)/)).toBeTruthy();
    // Le montant à remettre ne contient pas l'annulation : 20 000, pas 40 000.
    const panel = await remitPanel();
    expect(within(panel).getByText(/^20\s000 F$/)).toBeTruthy();
  });

  it('rapproche les souches et alerte sur un compte impossible', async () => {
    state.types = [{ ...TYPES[0], receivedQty: 1 }];
    state.sales = [saleOf()];
    renderCloture();

    expect(await screen.findByText(/2 vendu\(s\) sur 1/)).toBeTruthy();
    expect(screen.getByText('-1 en main')).toBeTruthy();
    expect(screen.getByText(/Plus de tickets vendus que reçus/)).toBeTruthy();
  });

  it('exporte le classeur avec la soirée et le poste', async () => {
    state.sales = [saleOf()];
    renderCloture();

    const button = await screen.findByRole('button', { name: /Exporter en Excel/ });
    fireEvent.click(button);
    await waitFor(() => expect(state.exported).toHaveLength(1));
    const args = state.exported[0] as unknown[];
    expect([args[2], args[3]]).toEqual(['Nouvel An', 'E1']);
  });

  it('exporte la fiche du poste, relisible telle quelle', async () => {
    state.sales = [saleOf()];
    renderCloture();

    fireEvent.click(await screen.findByRole('button', { name: /Fiche du poste/ }));
    await waitFor(() => expect(state.written).toHaveLength(1));
    expect(state.written[0].name).toBe('cloture_E1_2027-12-31');
    const sheet = JSON.parse(state.written[0].contents) as Record<string, unknown>;
    expect(sheet).toMatchObject({ format: 'actio.cloture', postCode: 'E1', activityId: 'soiree-1', cashToRemit: 20000 });
    // D57 : la fiche ne porte aucune vente.
    expect(state.written[0].contents).not.toMatch(/snapshot|soldAt/);
  });

  it('importe la fiche d\'un autre poste et additionne la soirée', async () => {
    state.sales = [saleOf()];
    state.fileToOpen = otherPostSheet();
    renderCloture();

    fireEvent.click(await screen.findByRole('button', { name: /Importer une fiche/ }));
    await waitFor(() => expect(state.savedSheets).toHaveLength(1));
    expect(await screen.findByText(/Clôture du poste E2 importée/)).toBeTruthy();
  });

  it('refuse une fiche qui concerne une autre soirée', async () => {
    state.sales = [saleOf()];
    state.fileToOpen = otherPostSheet({ activityId: 'autre', activityName: 'Gala' });
    renderCloture();

    fireEvent.click(await screen.findByRole('button', { name: /Importer une fiche/ }));
    expect(await screen.findByText(/Cette fiche est celle de « Gala »/)).toBeTruthy();
    expect(state.savedSheets).toHaveLength(0);
  });

  it('refuse un fichier qui n\'est pas une fiche Actio', async () => {
    state.sales = [saleOf()];
    state.fileToOpen = '{"format":"autre"}';
    renderCloture();

    fireEvent.click(await screen.findByRole('button', { name: /Importer une fiche/ }));
    expect(await screen.findByText(/n'est pas une fiche de clôture Actio/)).toBeTruthy();
    expect(state.savedSheets).toHaveLength(0);
  });

  it('montre chaque poste et le total de la soirée', async () => {
    state.sales = [saleOf()];
    state.imported = [
      { postCode: 'E2', activityId: 'soiree-1', sheet: JSON.parse(otherPostSheet()), importedAt: 3 },
    ];
    renderCloture();

    expect(await screen.findByText(/Toute la soirée \(2 postes\)/)).toBeTruthy();
    expect(screen.getByText('E1 · Koffi')).toBeTruthy();
    expect(screen.getByText('E2 · Awa')).toBeTruthy();
    const consolidated = sectionOf('Toute la soirée');
    // 20 000 ici + 30 000 là-bas, et 5 tickets. Le total de la soirée et la ligne VIP
    // consolidée affichent tous deux 50 000 F : les deux doivent être là.
    expect(within(consolidated).getByText(/TOTAL SOIRÉE · 5 ticket\(s\) · 3 vente\(s\)/)).toBeTruthy();
    // 50 000 F apparaît trois fois, et c'est juste : total de la soirée, espèces de tous les
    // postes (les deux caisses n'ont pris que du liquide), et la ligne VIP consolidée.
    expect(within(consolidated).getAllByText(/^50\s000 F$/)).toHaveLength(3);
    expect(within(consolidated).getByText('Espèces à remettre, tous postes')).toBeTruthy();
    expect(within(consolidated).getByText('5 × VIP à 10 000 F')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Retirer la fiche du poste E2/ }));
    await waitFor(() => expect(state.removed).toEqual(['E2']));
  });

  it('n\'offre pas d\'export quand il n\'y a rien à clôturer', async () => {
    renderCloture();
    const button = await screen.findByRole('button', { name: /Exporter en Excel/ });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/Aucune vente sur ce poste/)).toBeTruthy();
  });
});
