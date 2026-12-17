import { describe, expect, it } from 'vitest';
import type { TicketType } from '../types';
import type { Sale } from './sales';
import { summarizeSales } from './closure';

/**
 * La clôture du poste : « combien de chaque type a-t-on vendu, et combien la personne doit-elle
 * remettre ? ». C'est la question d'origine, et elle se pose à 4 h du matin, fatigué, devant une
 * liasse de billets : le calcul doit être évident à relire, et ne JAMAIS compter une annulation.
 */
const saleOf = (overrides: Partial<Sale> = {}): Sale => ({
  id: crypto.randomUUID(),
  number: 1,
  postCode: 'E1',
  activityId: 'soiree-1',
  snapshot: {
    kind: 'sale',
    activityName: 'Nouvel An',
    lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 1 }],
  },
  paymentType: 'cash',
  total: 10000,
  soldAt: 1,
  printCount: 1,
  voidedAt: null,
  voidReason: null,
  ...overrides,
});

const lines = (...parts: [string, string, number, number][]) =>
  parts.map(([ticketTypeId, label, unitPrice, quantity]) => ({ ticketTypeId, label, unitPrice, quantity }));

const TYPES: TicketType[] = [
  { id: 't-vip', activityId: 'soiree-1', label: 'VIP', unitPrice: 10000, color: '#a855f7', sortOrder: 0, receivedQty: 50, createdAt: 1 },
  { id: 't-ord', activityId: 'soiree-1', label: 'Ordinaire', unitPrice: 2000, color: '#16a34a', sortOrder: 1, receivedQty: 300, createdAt: 2 },
  { id: 't-sac', activityId: 'soiree-1', label: 'Sacré', unitPrice: 3000, color: '#f59e0b', sortOrder: 2, createdAt: 3 },
];

describe('summarizeSales', () => {
  it('rend une clôture vide quand rien n\'a été vendu', () => {
    const closure = summarizeSales([], TYPES);
    expect(closure).toMatchObject({
      lines: [],
      ticketCount: 0,
      total: 0,
      cashToRemit: 0,
      saleCount: 0,
      voidedCount: 0,
      voidedTotal: 0,
    });
    expect(closure.byPayment).toEqual({ wave: 0, cash: 0, orange_money: 0 });
  });

  it('compte les tickets par catégorie et le chiffre de chacune', () => {
    const closure = summarizeSales(
      [
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-vip', 'VIP', 10000, 2], ['t-ord', 'Ordinaire', 2000, 4]) }, total: 28000 }),
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-ord', 'Ordinaire', 2000, 1]) }, total: 2000 }),
      ],
      TYPES
    );

    expect(closure.lines).toEqual([
      { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2, revenue: 20000 },
      { ticketTypeId: 't-ord', label: 'Ordinaire', unitPrice: 2000, quantity: 5, revenue: 10000 },
    ]);
    expect(closure.ticketCount).toBe(7);
    expect(closure.total).toBe(30000);
    expect(closure.saleCount).toBe(2);
  });

  it('ne compte JAMAIS une vente annulée, mais la chiffre à part', () => {
    const closure = summarizeSales(
      [
        saleOf({ total: 10000 }),
        saleOf({ total: 10000, voidedAt: 2, voidReason: 'Mauvaise catégorie' }),
      ],
      TYPES
    );
    expect(closure).toMatchObject({
      ticketCount: 1,
      total: 10000,
      saleCount: 1,
      voidedCount: 1,
      voidedTotal: 10000,
    });
  });

  it('sépare les encaissements par mode, et ne fait remettre que les espèces', () => {
    const closure = summarizeSales(
      [
        saleOf({ paymentType: 'cash', total: 10000 }),
        saleOf({ paymentType: 'cash', total: 2000 }),
        saleOf({ paymentType: 'wave', total: 3000 }),
        saleOf({ paymentType: 'orange_money', total: 5000 }),
        saleOf({ paymentType: 'cash', total: 9000, voidedAt: 1, voidReason: 'erreur' }),
      ],
      TYPES
    );
    expect(closure.byPayment).toEqual({ cash: 12000, wave: 3000, orange_money: 5000 });
    // D56 : Wave et Orange Money sont déjà chez l'opérateur, on ne les remet pas de la main à la main.
    expect(closure.cashToRemit).toBe(12000);
    expect(closure.total).toBe(20000);
  });

  it('distingue deux prix d\'une même catégorie quand le prix a changé dans la nuit', () => {
    const closure = summarizeSales(
      [
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-vip', 'VIP', 10000, 1]) }, total: 10000 }),
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-vip', 'VIP', 8000, 2]) }, total: 16000 }),
      ],
      TYPES
    );
    // Deux lignes, pas une moyenne : la caisse doit pouvoir se recompter billet par billet.
    expect(closure.lines).toEqual([
      { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 1, revenue: 10000 },
      { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 8000, quantity: 2, revenue: 16000 },
    ]);
    expect(closure.total).toBe(26000);
  });

  it('garde le libellé imprimé, même si la catégorie a été renommée ou supprimée depuis', () => {
    const closure = summarizeSales(
      [saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-disparu', 'Early bird', 1500, 3]) }, total: 4500 })],
      TYPES
    );
    expect(closure.lines[0]).toMatchObject({ label: 'Early bird', quantity: 3, revenue: 4500 });
  });

  it('rapproche les souches reçues des tickets vendus', () => {
    const closure = summarizeSales(
      [
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-vip', 'VIP', 10000, 2]) }, total: 20000 }),
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-vip', 'VIP', 10000, 1]) }, total: 10000, voidedAt: 1 }),
      ],
      TYPES
    );
    // Seules les catégories dont on a compté les souches apparaissent (D60), et l'annulation ne
    // consomme pas de souche : le ticket annulé est repris, pas vendu.
    expect(closure.stock).toEqual([
      { ticketTypeId: 't-vip', label: 'VIP', receivedQty: 50, sold: 2, remaining: 48 },
      { ticketTypeId: 't-ord', label: 'Ordinaire', receivedQty: 300, sold: 0, remaining: 300 },
    ]);
  });

  it('trie les lignes dans l\'ordre des catégories, les disparues à la fin', () => {
    const closure = summarizeSales(
      [
        saleOf({ snapshot: { kind: 'sale', activityName: 'N', lines: lines(['t-disparu', 'Early bird', 1500, 1], ['t-sac', 'Sacré', 3000, 1], ['t-vip', 'VIP', 10000, 1]) }, total: 14500 }),
      ],
      TYPES
    );
    expect(closure.lines.map((l) => l.label)).toEqual(['VIP', 'Sacré', 'Early bird']);
  });
});
