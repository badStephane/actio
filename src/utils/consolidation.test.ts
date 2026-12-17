import { describe, expect, it } from 'vitest';
import type { Closure } from './closure';
import type { ClosureSheet } from './closureFile';
import type { ImportedClosure } from './importedClosures';
import { consolidate } from './consolidation';

/**
 * La consolidation de fin de soirée : trois entrées, trois caisses, un seul chiffre à remettre.
 *
 * Elle n'additionne que des AGRÉGATS (D57) : ce poste connaît ses ventes, et des autres il ne
 * connaît que leur fiche. Deux lignes ne fusionnent que si elles portent le même identifiant de
 * catégorie ET le même prix — c'est précisément ce que la fiche de soirée garantit (D55, R13).
 */
const OWN: Closure = {
  lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2, revenue: 20000 }],
  stock: [{ ticketTypeId: 't-vip', label: 'VIP', receivedQty: 50, sold: 2, remaining: 48 }],
  ticketCount: 2,
  total: 20000,
  byPayment: { cash: 20000, wave: 0, orange_money: 0 },
  cashToRemit: 20000,
  saleCount: 1,
  voidedCount: 0,
  voidedTotal: 0,
};

const sheetOf = (overrides: Partial<ClosureSheet> = {}): ClosureSheet => ({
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
  byPayment: { cash: 25000, wave: 5000, orange_money: 0 },
  cashToRemit: 25000,
  saleCount: 2,
  voidedCount: 1,
  voidedTotal: 4000,
  ...overrides,
});

const importedOf = (sheet: ClosureSheet): ImportedClosure => ({
  postCode: sheet.postCode,
  activityId: sheet.activityId,
  sheet,
  importedAt: 3,
});

describe('consolidate', () => {
  it('rend le poste seul quand aucune fiche n\'a été importée', () => {
    const result = consolidate(OWN, { code: 'E1', label: 'Koffi' }, [], 'soiree-1');
    expect(result.posts).toEqual([
      { postCode: 'E1', postLabel: 'Koffi', ticketCount: 2, total: 20000, cashToRemit: 20000, saleCount: 1, voidedCount: 0, isOwn: true },
    ]);
    expect(result.total).toBe(20000);
  });

  it('additionne les postes et fusionne les catégories de même prix', () => {
    const result = consolidate(OWN, { code: 'E1', label: 'Koffi' }, [importedOf(sheetOf())], 'soiree-1');

    expect(result.lines).toEqual([
      { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 5, revenue: 50000 },
    ]);
    expect(result).toMatchObject({
      ticketCount: 5,
      total: 50000,
      cashToRemit: 45000,
      saleCount: 3,
      voidedCount: 1,
      voidedTotal: 4000,
    });
    expect(result.byPayment).toEqual({ cash: 45000, wave: 5000, orange_money: 0 });
  });

  it('ne fusionne pas deux prix différents de la même catégorie', () => {
    const result = consolidate(OWN, { code: 'E1', label: 'Koffi' }, [
      importedOf(
        sheetOf({
          lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 8000, quantity: 1, revenue: 8000 }],
          ticketCount: 1,
          total: 8000,
          byPayment: { cash: 8000, wave: 0, orange_money: 0 },
          cashToRemit: 8000,
          saleCount: 1,
        })
      ),
    ], 'soiree-1');
    // Un poste qui a vendu moins cher doit se voir : c'est un écart de réglage, pas un détail.
    expect(result.lines).toHaveLength(2);
    expect(result.total).toBe(28000);
  });

  it('range les postes par code, le nôtre en tête', () => {
    const result = consolidate(OWN, { code: 'E3', label: 'Koffi' }, [
      importedOf(sheetOf({ postCode: 'E2' })),
      importedOf(sheetOf({ postCode: 'E1' })),
    ], 'soiree-1');
    expect(result.posts.map((p) => p.postCode)).toEqual(['E3', 'E1', 'E2']);
    expect(result.posts.map((p) => p.isOwn)).toEqual([true, false, false]);
  });

  it('ignore une fiche qui ne concerne pas cette soirée', () => {
    const result = consolidate(OWN, { code: 'E1', label: 'Koffi' }, [
      importedOf(sheetOf({ activityId: 'autre-soiree' })),
    ], 'soiree-1');
    expect(result.posts).toHaveLength(1);
    expect(result.total).toBe(20000);
  });
});
