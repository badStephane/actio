import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import type { TicketType } from '../types';
import type { Sale } from './sales';
import { summarizeSales } from './closure';
import { exportClosureToExcel } from './closureExport';

/** Le classeur part sur une clé USB chez le trésorier : on vérifie son contenu, pas son écriture. */
vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('xlsx')>();
  return { ...actual, writeFile: vi.fn() };
});

const TYPES: TicketType[] = [
  { id: 't-vip', activityId: 's1', label: 'VIP', unitPrice: 10000, color: '#a855f7', sortOrder: 0, receivedQty: 50, createdAt: 1 },
];

const saleOf = (overrides: Partial<Sale> = {}): Sale => ({
  id: 'v1',
  number: 1,
  postCode: 'E1',
  activityId: 's1',
  snapshot: {
    kind: 'sale',
    activityName: 'Nouvel An',
    lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2 }],
  },
  paymentType: 'cash',
  total: 20000,
  soldAt: Date.parse('2027-12-31T22:30:00+01:00'),
  printCount: 1,
  voidedAt: null,
  voidReason: null,
  ...overrides,
});

const sheets = () => {
  const book = vi.mocked(XLSX.writeFile).mock.calls[0][0];
  return {
    name: vi.mocked(XLSX.writeFile).mock.calls[0][1],
    cloture: XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets['Clôture'], { defval: '' }),
    ventes: XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets['Ventes'], { defval: '' }),
  };
};

beforeEach(() => vi.mocked(XLSX.writeFile).mockClear());

describe('exportClosureToExcel', () => {
  it('écrit les totaux, les espèces à remettre et les souches', () => {
    const sales = [
      saleOf(),
      saleOf({
        id: 'v2',
        number: 2,
        paymentType: 'wave',
        total: 10000,
        snapshot: {
          kind: 'sale',
          activityName: 'Nouvel An',
          lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 1 }],
        },
      }),
    ];
    exportClosureToExcel(summarizeSales(sales, TYPES), sales, 'Nouvel An', 'E1');

    const { cloture, name } = sheets();
    expect(name).toMatch(/^cloture_E1_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const remit = cloture.find((r) => r.Rubrique === 'À REMETTRE (espèces)');
    // Montant en NOMBRE : le trésorier l'additionne dans son tableur.
    expect(remit?.['Montant (F CFA)']).toBe(20000);
    expect(cloture.find((r) => r.Rubrique === 'Catégorie')?.Quantité).toBe(3);
    expect(cloture.find((r) => r.Rubrique === 'Total vendu')?.['Montant (F CFA)']).toBe(30000);
    expect(cloture.find((r) => r.Rubrique === 'Souches')?.Détail).toContain('3 vendu(s) sur 50');
  });

  it('détaille chaque vente, annulations marquées, pour que les totaux se refassent', () => {
    const sales = [saleOf(), saleOf({ id: 'v2', number: 2, voidedAt: 1, voidReason: 'Mauvaise catégorie' })];
    exportClosureToExcel(summarizeSales(sales, TYPES), sales, 'Nouvel An', 'E1');

    const { ventes, cloture } = sheets();
    expect(ventes).toHaveLength(2);
    expect(ventes[0]).toMatchObject({ 'N°': 'E1-0001', Tickets: '2 × VIP', 'Mode de paiement': 'Espèces', Annulée: '' });
    expect(ventes[1]).toMatchObject({ 'N°': 'E1-0002', Annulée: 'OUI', Motif: 'Mauvaise catégorie' });
    // L'annulation est chiffrée à part, jamais dans le total.
    expect(cloture.find((r) => r.Rubrique === 'Annulations')?.['Montant (F CFA)']).toBe(20000);
    expect(cloture.find((r) => r.Rubrique === 'Total vendu')?.['Montant (F CFA)']).toBe(20000);
  });

  it('neutralise un libellé qui passerait pour une formule', () => {
    const sales = [
      saleOf({
        snapshot: { kind: 'sale', activityName: 'N', lines: [{ ticketTypeId: 't-x', label: '=VIP', unitPrice: 1000, quantity: 1 }] },
        total: 1000,
      }),
    ];
    exportClosureToExcel(summarizeSales(sales, []), sales, '=Soirée', 'E1');

    const { cloture } = sheets();
    expect(cloture.find((r) => r.Rubrique === 'Soirée')?.Détail).toBe("'=Soirée");
    // Le libellé est en tête de cellule dans la feuille de clôture : c'est là que le danger est.
    expect(cloture.find((r) => r.Rubrique === 'Catégorie')?.Détail).toBe("'=VIP à 1000");
  });
});
