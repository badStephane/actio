import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sale } from './sales';

const state = vi.hoisted(() => ({ sales: [] as Sale[], activityName: 'Nouvel An' }));

vi.mock('./sales', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./sales')>();
  return {
    ...actual,
    getSaleByNumber: async (number: number) => state.sales.find((s) => s.number === number) ?? null,
  };
});
vi.mock('./activities', () => ({
  getActivityById: async () => ({ id: 'soiree-1', name: state.activityName, kind: 'billetterie', color: '#000', createdAt: 1 }),
}));

import { verifySale } from './saleVerifyStore';

const SALE: Sale = {
  id: 'id-42',
  number: 42,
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
  soldAt: 1_700_000_000_000,
  printCount: 1,
  voidedAt: null,
  voidReason: null,
};

beforeEach(() => {
  state.sales = [SALE];
  state.activityName = 'Nouvel An';
});

describe('verifySale', () => {
  it('refuse une saisie illisible sans rien chercher', async () => {
    expect(await verifySale('bonjour')).toEqual({ status: 'invalid' });
  });

  it('dit quand aucun ticket ne porte ce numéro', async () => {
    expect(await verifySale('E1-0099')).toEqual({ status: 'unknown', postCode: 'E1', number: 99 });
  });

  it('reconnaît un ticket vendu par un autre poste', async () => {
    // Le numéro existe ici, mais sur un autre poste : ce ticket se vérifie là-bas (D55, D57).
    expect(await verifySale('E2-0042')).toEqual({ status: 'other_post', number: 42, soldBy: 'E1' });
  });

  it('refuse un QR dont l\'identifiant n\'est pas celui du numéro', async () => {
    expect(await verifySale('ACTIO:V:E1-0042:pas-le-bon')).toEqual({ status: 'mismatch', number: 42 });
  });

  it('vérifie un ticket et rend le nom ACTUEL de la soirée', async () => {
    state.activityName = 'Nouvel An (reporté)';
    const result = await verifySale('ACTIO:V:E1-0042:id-42');
    expect(result).toMatchObject({ status: 'verified', activityName: 'Nouvel An (reporté)', isVoided: false });
    if (result.status === 'verified') {
      // L'instantané gelé reste la vérité du papier (D32).
      expect(result.sale.snapshot.activityName).toBe('Nouvel An');
    }
  });

  it('vérifie aussi sur le numéro seul, et signale une vente annulée', async () => {
    state.sales = [{ ...SALE, voidedAt: 2, voidReason: 'Mauvaise catégorie' }];
    const result = await verifySale('n° e1-42');
    expect(result).toMatchObject({ status: 'verified', isVoided: true });
  });
});
