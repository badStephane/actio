import { describe, expect, it } from 'vitest';
import type { Activity } from '../types';
import type { Closure } from './closure';
import { buildClosureSheet, CLOSURE_SHEET_FORMAT, parseClosureSheet, sheetFileName } from './closureFile';

/**
 * La fiche de clôture circule EN FICHIER entre les postes (D55), souvent sur une clé USB qui a
 * déjà servi à tout. Elle ne porte que des agrégats, jamais des ventes (D57), et sa lecture refuse
 * tout ce qui n'est pas exactement ce qu'Actio a écrit : une consolidation fausse est pire que
 * pas de consolidation du tout.
 */
const SOIREE: Activity = {
  id: 'soiree-1',
  name: 'Nouvel An',
  color: '#2563B8',
  kind: 'billetterie',
  eventDate: '2027-12-31',
  createdAt: 1,
};

const CLOSURE: Closure = {
  lines: [{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10000, quantity: 2, revenue: 20000 }],
  stock: [{ ticketTypeId: 't-vip', label: 'VIP', receivedQty: 50, sold: 2, remaining: 48 }],
  ticketCount: 2,
  total: 20000,
  byPayment: { cash: 15000, wave: 5000, orange_money: 0 },
  cashToRemit: 15000,
  saleCount: 2,
  voidedCount: 1,
  voidedTotal: 3000,
};

const sheetText = (): string =>
  JSON.stringify(buildClosureSheet(CLOSURE, SOIREE, { code: 'E2', label: 'Awa' }, 1_700_000_000_000));

/** Une fiche valide dont on altère un champ, pour éprouver la lecture. */
const altered = (change: Record<string, unknown>): string =>
  JSON.stringify({ ...JSON.parse(sheetText()), ...change });

describe('buildClosureSheet', () => {
  it('écrit des agrégats, le poste et la soirée — et aucune vente', () => {
    const sheet = buildClosureSheet(CLOSURE, SOIREE, { code: 'E2', label: 'Awa' }, 1_700_000_000_000);
    expect(sheet).toMatchObject({
      format: CLOSURE_SHEET_FORMAT,
      version: 1,
      postCode: 'E2',
      postLabel: 'Awa',
      activityId: 'soiree-1',
      activityName: 'Nouvel An',
      activityDate: '2027-12-31',
      closedAt: 1_700_000_000_000,
      cashToRemit: 15000,
      total: 20000,
    });
    // D57 : rien qui ressemble à une vente, ni numéro, ni identifiant, ni horodatage de vente.
    expect(JSON.stringify(sheet)).not.toMatch(/sales|number|snapshot|soldAt/);
  });

  it('nomme le fichier par le poste et la soirée', () => {
    expect(sheetFileName('E2', '2027-12-31')).toBe('cloture_E2_2027-12-31');
    // Soirée sans date : on retombe sur le poste seul, pas sur « undefined ».
    expect(sheetFileName('E2')).toBe('cloture_E2');
  });
});

describe('parseClosureSheet', () => {
  it('relit ce qu\'elle a écrit', () => {
    const sheet = parseClosureSheet(sheetText());
    expect(sheet.postCode).toBe('E2');
    expect(sheet.lines).toEqual(CLOSURE.lines);
    expect(sheet.stock).toEqual(CLOSURE.stock);
  });

  it('refuse ce qui n\'est pas une fiche Actio', () => {
    expect(() => parseClosureSheet('pas du json')).toThrow(/fiche de clôture/i);
    expect(() => parseClosureSheet('[]')).toThrow(/fiche de clôture/i);
    expect(() => parseClosureSheet(altered({ format: 'autre.chose' }))).toThrow(/fiche de clôture/i);
  });

  it('refuse une fiche d\'une version qu\'elle ne connaît pas', () => {
    expect(() => parseClosureSheet(altered({ version: 2 }))).toThrow(/version plus récente/i);
  });

  it('refuse un poste ou une soirée illisibles', () => {
    expect(() => parseClosureSheet(altered({ postCode: '' }))).toThrow(/poste/i);
    expect(() => parseClosureSheet(altered({ postCode: 'e 2' }))).toThrow(/poste/i);
    expect(() => parseClosureSheet(altered({ activityId: '' }))).toThrow(/soirée/i);
    expect(() => parseClosureSheet(altered({ activityName: '   ' }))).toThrow(/soirée/i);
  });

  it('refuse des montants qui ne sont pas des entiers de francs CFA', () => {
    expect(() => parseClosureSheet(altered({ total: 20000.5 }))).toThrow(/montant/i);
    expect(() => parseClosureSheet(altered({ cashToRemit: -1 }))).toThrow(/montant/i);
    expect(() => parseClosureSheet(altered({ ticketCount: 1.5 }))).toThrow(/montant/i);
  });

  it('refuse une fiche dont les totaux ne tombent pas juste', () => {
    // Le total doit être la somme des lignes : une fiche retouchée à la main se voit ici.
    expect(() => parseClosureSheet(altered({ total: 19000 }))).toThrow(/ne correspondent pas/i);
    // Les modes de paiement doivent sommer au total.
    expect(() =>
      parseClosureSheet(altered({ byPayment: { cash: 1000, wave: 0, orange_money: 0 } }))
    ).toThrow(/ne correspondent pas/i);
    // Les espèces à remettre sont celles du mode « espèces », pas un autre chiffre.
    expect(() => parseClosureSheet(altered({ cashToRemit: 20000 }))).toThrow(/ne correspondent pas/i);
  });

  it('refuse une ligne illisible plutôt que de l\'ignorer', () => {
    expect(() => parseClosureSheet(altered({ lines: 'VIP' }))).toThrow(/fiche de clôture/i);
    expect(() =>
      parseClosureSheet(altered({ lines: [{ ticketTypeId: 't', label: '', unitPrice: 1, quantity: 1, revenue: 1 }] }))
    ).toThrow(/libellé/i);
    expect(() =>
      parseClosureSheet(
        altered({ lines: [{ ticketTypeId: 't', label: 'VIP', unitPrice: 10000, quantity: 2, revenue: 999 }] })
      )
    ).toThrow(/ne correspondent pas/i);
  });

  it('accepte une fiche sans souches : les compter est facultatif (D60)', () => {
    const sheet = parseClosureSheet(altered({ stock: [] }));
    expect(sheet.stock).toEqual([]);
  });
});
