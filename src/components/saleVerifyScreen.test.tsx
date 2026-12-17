// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { Sale } from '../utils/sales';

/**
 * L'écran « Vérifier » reçoit DEUX papiers avec une seule douchette : le reçu d'une inscription et
 * le ticket d'une soirée. Ce qui est vérifié ici, c'est qu'il n'y a pas de mode à choisir avant de
 * scanner — à l'entrée, à 1 h du matin, personne ne choisit un mode.
 */
const state = vi.hoisted(() => ({ sales: [] as Sale[], receiptAsked: [] as string[] }));

vi.mock('../utils/sales', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/sales')>();
  return {
    ...actual,
    getSaleByNumber: async (number: number) => state.sales.find((s) => s.number === number) ?? null,
  };
});
vi.mock('../utils/activities', () => ({
  getActivityById: async () => ({ id: 'soiree-1', name: 'Nouvel An', kind: 'billetterie', color: '#000', createdAt: 1 }),
}));
vi.mock('../utils/receiptVerifyStore', () => ({
  verifyReceipt: async (raw: string) => {
    state.receiptAsked.push(raw);
    return { status: 'invalid' as const };
  },
}));

import ReceiptVerify from '../pages/ReceiptVerify';

const SALE: Sale = {
  id: 'id-42',
  number: 42,
  postCode: 'E1',
  activityId: 'soiree-1',
  snapshot: {
    kind: 'sale',
    activityName: 'Nouvel An',
    activityDate: '2027-12-31',
    lines: [
      { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2 },
      { ticketTypeId: 't-ord', label: 'Ordinaire', unitPrice: 2000, quantity: 1 },
    ],
  },
  paymentType: 'cash',
  total: 22000,
  soldAt: Date.parse('2027-12-31T22:30:00+01:00'),
  printCount: 1,
  voidedAt: null,
  voidReason: null,
};

const verify = (value: string) => {
  fireEvent.change(screen.getByLabelText(/Numéro du reçu/), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
};

beforeEach(() => {
  state.sales = [SALE];
  state.receiptAsked = [];
  render(
    <MemoryRouter>
      <ReceiptVerify />
    </MemoryRouter>
  );
});
afterEach(cleanup);

describe('Vérifier un ticket de soirée', () => {
  it('lit le QR du ticket et montre ce qui a été encaissé', async () => {
    verify('ACTIO:V:E1-0042:id-42');
    expect(await screen.findByText(/Ticket vérifié/)).toBeTruthy();
    expect(screen.getByText('2 × VIP')).toBeTruthy();
    expect(screen.getByText(/^22\s000 F$/)).toBeTruthy();
    // Le lecteur de reçus n'a pas été dérangé : la saisie a tranché toute seule.
    expect(state.receiptAsked).toHaveLength(0);
  });

  it('accepte le numéro tapé à la main quand le QR est froissé', async () => {
    verify('e1-42');
    expect(await screen.findByText(/Ticket vérifié/)).toBeTruthy();
  });

  it('annonce d\'abord une vente annulée', async () => {
    state.sales = [{ ...SALE, voidedAt: 2, voidReason: 'Mauvaise catégorie' }];
    verify('E1-0042');
    expect(await screen.findByText(/Vente annulée/)).toBeTruthy();
    expect(screen.getByText(/Mauvaise catégorie/)).toBeTruthy();
  });

  it('renvoie un ticket d\'un autre poste à sa machine', async () => {
    verify('E2-0042');
    expect(await screen.findByText(/Ticket vendu par le poste E1/)).toBeTruthy();
  });

  it('laisse les reçus d\'inscription au lecteur de reçus', async () => {
    verify('0012');
    expect(await screen.findByText(/Saisie illisible/)).toBeTruthy();
    expect(state.receiptAsked).toEqual(['0012']);
  });
});
