// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { Activity, TicketType } from '../types';
import type { Sale } from '../utils/sales';

/**
 * La caisse (lot C). Ce qui est vérifié ici est ce qui coûte de l'argent à l'entrée d'une soirée :
 * le total annoncé, la vente écrite AVANT l'impression, le duplicata, et l'annulation motivée.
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
  { id: 't-vip', activityId: 'soiree-1', label: 'VIP', unitPrice: 10000, color: '#a855f7', sortOrder: 0, createdAt: 1 },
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
    activityDate: '2027-12-31',
    lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2 }],
  },
  paymentType: 'cash',
  total: 20000,
  soldAt: Date.parse('2027-12-31T22:30:00+01:00'),
  printCount: 0,
  voidedAt: null,
  voidReason: null,
  ...overrides,
});

const state = vi.hoisted(() => ({
  post: null as { code: string; label: string } | null,
  soirees: [] as Activity[],
  types: [] as TicketType[],
  sales: [] as Sale[],
  created: [] as unknown[],
  voided: [] as unknown[],
  printed: [] as Sale[],
  createError: null as string | null,
  printError: null as string | null,
}));

vi.mock('../utils/activities', () => ({ getActivities: async () => state.soirees }));
vi.mock('../utils/ticketTypes', () => ({ getTicketTypes: async () => state.types }));
vi.mock('../utils/cashPost', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/cashPost')>();
  return {
    ...actual,
    loadCashPost: async () => state.post,
    saveCashPost: async (post: { code: string; label: string }) => {
      state.post = post;
      return post;
    },
  };
});
vi.mock('../utils/sales', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/sales')>();
  return {
    ...actual,
    listSales: async () => state.sales,
    createSale: async (input: unknown) => {
      if (state.createError) throw new Error(state.createError);
      state.created.push(input);
      const sale = saleOf({ total: 22000 });
      state.sales = [sale];
      return sale;
    },
    voidSale: async (sale: Sale, reason: string) => {
      state.voided.push({ id: sale.id, reason });
      return { ...sale, voidedAt: 1, voidReason: reason };
    },
  };
});

import Caisse from '../pages/Caisse';
import { ReceiptPrintContext } from './receiptPrintContext';
import { setWriteLock } from '../utils/writeLock';

const printSale = async (sale: Sale): Promise<Sale> => {
  if (state.printError) throw new Error(state.printError);
  state.printed.push(sale);
  return { ...sale, printCount: sale.printCount + 1 };
};

const renderCaisse = () =>
  render(
    <ReceiptPrintContext.Provider
      value={{ printFor: vi.fn(), printSample: vi.fn(), printSale, isPrinting: false }}
    >
      <MemoryRouter>
        <Caisse />
      </MemoryRouter>
    </ReceiptPrintContext.Provider>
  );

/** Met deux VIP et un Ordinaire au panier, comme à l'entrée. */
const fillCart = async () => {
  const vip = await screen.findByRole('button', { name: /Ajouter un ticket VIP/ });
  fireEvent.click(vip);
  fireEvent.click(vip);
  fireEvent.click(screen.getByRole('button', { name: /Ajouter un ticket Ordinaire/ }));
};

beforeEach(() => {
  state.post = { code: 'E1', label: 'Koffi' };
  state.soirees = [SOIREE];
  state.types = TYPES;
  state.sales = [];
  state.created = [];
  state.voided = [];
  state.printed = [];
  state.createError = null;
  state.printError = null;
});
afterEach(() => {
  cleanup();
  setWriteLock(null);
});

describe('Poste de caisse', () => {
  it('exige le réglage du poste avant toute vente', async () => {
    state.post = null;
    renderCaisse();
    // Le dialogue est relu à chaque étape : le garder dans une variable revient à taper dans un
    // nœud détaché si l'écran se re-rend entre-temps, ce qui ne se voyait que sur machine lente.
    const dialogue = () => screen.getByRole('dialog', { name: /Réglez ce poste/ });
    await screen.findByRole('dialog', { name: /Réglez ce poste/ });

    // Pas d'échappatoire au premier démarrage : sans code, aucune vente ne peut être numérotée.
    expect(within(dialogue()).queryByRole('button', { name: 'Fermer' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Ajouter un ticket VIP/ })).toBeNull();

    fireEvent.change(within(dialogue()).getByLabelText(/Code du poste/), { target: { value: 'entree 2' } });
    const enregistrer = within(dialogue()).getByRole('button', { name: 'Enregistrer' });
    expect(enregistrer).toBeTruthy();
    fireEvent.click(enregistrer);

    // Le code est normalisé comme en base : majuscules et tirets.
    await waitFor(() => expect(state.post).toEqual({ code: 'ENTREE-2', label: '' }));
  });

  it('montre le poste en cours sur la caisse', async () => {
    renderCaisse();
    expect(await screen.findByRole('button', { name: /Poste E1 · Koffi/ })).toBeTruthy();
  });
});

describe('Encaissement', () => {
  it('totalise le panier et encaisse, ticket compris', async () => {
    renderCaisse();
    await fillCart();

    expect(screen.getByText('3 tickets', { exact: false })).toBeTruthy();
    const checkout = screen.getByRole('button', { name: /^Encaisser 22\s000 F$/ });
    fireEvent.click(checkout);

    await waitFor(() => expect(state.created).toHaveLength(1));
    expect(state.created[0]).toMatchObject({
      paymentType: 'cash',
      cart: [
        { ticketTypeId: 't-vip', quantity: 2 },
        { ticketTypeId: 't-ord', quantity: 1 },
      ],
    });
    expect(state.printed).toHaveLength(1);
    expect(await screen.findByText(/Vente E1-0001 encaissée et imprimée/)).toBeTruthy();
    // Panier vidé : le client suivant ne doit pas hériter des tickets du précédent.
    await waitFor(() => expect(screen.getByRole('button', { name: /^Encaisser 0 F$/ })).toBeTruthy());
  });

  it('garde la vente quand l\'imprimante tombe en panne', async () => {
    state.printError = 'imprimante indisponible';
    renderCaisse();
    await fillCart();
    fireEvent.click(screen.getByRole('button', { name: /^Encaisser 22\s000 F$/ }));

    await waitFor(() => expect(state.created).toHaveLength(1));
    // L'argent a été pris : le message le dit, et renvoie vers la réimpression.
    expect(await screen.findByText(/encaissée, mais l'impression a échoué/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Réimprimer le ticket E1-0001/ })).toBeTruthy();
  });

  it('n\'écrit rien quand l\'encaissement est refusé', async () => {
    state.createError = 'Poste de caisse non réglé : enregistrez son code avant d\'encaisser.';
    renderCaisse();
    await fillCart();
    fireEvent.click(screen.getByRole('button', { name: /^Encaisser 22\s000 F$/ }));

    expect(await screen.findByText(/Poste de caisse non réglé/)).toBeTruthy();
    expect(state.printed).toHaveLength(0);
    // Le panier reste tel quel : l'opérateur retente sans tout ressaisir.
    expect(screen.getByRole('button', { name: /^Encaisser 22\s000 F$/ })).toBeTruthy();
  });

  it('aide à rendre la monnaie en espèces, et se tait sur un paiement mobile', async () => {
    renderCaisse();
    await fillCart();

    fireEvent.change(screen.getByLabelText('Montant remis'), { target: { value: '25 000' } });
    expect(screen.getByText(/À rendre : 3\s000 F/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Montant remis'), { target: { value: '20 000' } });
    expect(screen.getByText(/Il manque 2\s000 F/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Montant remis'), { target: { value: '22,50' } });
    expect(screen.getByText(/Montant illisible/)).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /Wave/ }));
    await waitFor(() => expect(screen.queryByLabelText('Montant remis')).toBeNull());
  });
});

describe('Rattrapage', () => {
  it('réimprime un ticket déjà sorti', async () => {
    state.sales = [saleOf({ printCount: 1 })];
    renderCaisse();
    fireEvent.click(await screen.findByRole('button', { name: /Réimprimer le ticket E1-0001/ }));
    await waitFor(() => expect(state.printed).toHaveLength(1));
    expect(await screen.findByText(/Duplicata du ticket E1-0001 imprimé/)).toBeTruthy();
  });

  it('exige un motif pour annuler une vente', async () => {
    state.sales = [saleOf()];
    renderCaisse();
    fireEvent.click(await screen.findByRole('button', { name: /Annuler la vente E1-0001/ }));
    const dialog = await screen.findByRole('dialog', { name: /Annuler la vente E1-0001/ });

    fireEvent.change(within(dialog).getByLabelText(/Motif/), { target: { value: '  ' } });
    expect(within(dialog).getByRole('button', { name: 'Annuler la vente' }).hasAttribute('disabled')).toBe(true);

    fireEvent.change(within(dialog).getByLabelText(/Motif/), { target: { value: 'Mauvaise catégorie' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler la vente' }));
    await waitFor(() => expect(state.voided).toEqual([{ id: 'v1', reason: 'Mauvaise catégorie' }]));
  });

  it('montre les annulations barrées, avec leur motif', async () => {
    state.sales = [saleOf({ voidedAt: 2, voidReason: 'Client parti' })];
    renderCaisse();
    expect(await screen.findByText(/Annulée · Client parti/)).toBeTruthy();
    // Plus rien à réimprimer ni à annuler sur une vente annulée.
    expect(screen.queryByRole('button', { name: /Réimprimer/ })).toBeNull();
  });
});

describe('Soirée sans réglage', () => {
  it('renvoie aux catégories quand il n\'y a rien à vendre', async () => {
    state.types = [];
    renderCaisse();
    expect(await screen.findByText(/aucune catégorie en vente/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Régler les catégories' })).toBeTruthy();
  });

  it('renvoie aux soirées quand il n\'y en a aucune', async () => {
    state.soirees = [];
    renderCaisse();
    expect(await screen.findByText('Aucune soirée active.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Créer une soirée' })).toBeTruthy();
  });
});

describe('Licence : encaissement fermé (D71)', () => {
  it("grise « Encaisser » et dit où lire pourquoi, le panier restant composé", async () => {
    // Arrange : la licence ne couvre plus la saisie ; la caisse reste ouverte en lecture.
    setWriteLock("L'essai de 30 jours est terminé : la saisie est fermée.");
    renderCaisse();
    await fillCart();

    // Act
    const encaisser = screen.getByRole('button', { name: /Encaisser/ });

    // Assert : le panier est intact, le bouton refuse, et il dit où lire la raison.
    expect((encaisser as HTMLButtonElement).disabled).toBe(true);
    expect(encaisser.getAttribute('title')).toMatch(/bandeau/);
    expect(state.created).toHaveLength(0);
  });

  it("rouvre le bouton dès que le verrou tombe, sans changer d'écran", async () => {
    // Un import de licence en plein panier ne doit pas laisser un bouton gris derrière lui.
    setWriteLock('fermé');
    renderCaisse();
    await fillCart();
    expect((screen.getByRole('button', { name: /Encaisser/ }) as HTMLButtonElement).disabled).toBe(true);

    setWriteLock(null);

    await waitFor(() =>
      expect((screen.getByRole('button', { name: /Encaisser/ }) as HTMLButtonElement).disabled).toBe(false),
    );
  });
});
