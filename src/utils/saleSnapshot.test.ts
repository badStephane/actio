import { describe, expect, it } from 'vitest';
import { Activity, TicketType } from '../types';
import { addTicket, EMPTY_CART, setQuantity } from './cart';
import {
  buildSaleSnapshot,
  formatSaleNumber,
  parseSaleSnapshot,
  saleQrPayload,
  snapshotTicketCount,
} from './saleSnapshot';

const soiree: Activity = {
  id: 'soiree-1',
  name: 'Nouvel An 2027',
  color: '#2563eb',
  kind: 'billetterie',
  eventDate: '2026-12-31',
  createdAt: 1,
};

const type = (id: string, label: string, unitPrice: number): TicketType => ({
  id,
  activityId: 'soiree-1',
  label,
  unitPrice,
  color: '#2563eb',
  sortOrder: 0,
  createdAt: 1,
});

const cart = setQuantity(
  addTicket(addTicket(EMPTY_CART, type('t-vip', 'VIP', 10_000)), type('t-ord', 'Ordinaire', 2_000)),
  't-vip',
  2
);

describe('instantané de vente', () => {
  it('recopie la soirée et les lignes, prix compris', () => {
    expect(buildSaleSnapshot(cart, soiree)).toEqual({
      kind: 'sale',
      activityName: 'Nouvel An 2027',
      activityDate: '2026-12-31',
      lines: [
        { ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10_000, quantity: 2 },
        { ticketTypeId: 't-ord', label: 'Ordinaire', unitPrice: 2_000, quantity: 1 },
      ],
    });
  });

  it('omet la date quand la soirée n\'en porte pas', () => {
    expect(buildSaleSnapshot(cart, { ...soiree, eventDate: undefined })).not.toHaveProperty('activityDate');
  });

  it('refuse de figer un panier vide : une vente sans ligne n\'existe pas', () => {
    expect(() => buildSaleSnapshot(EMPTY_CART, soiree)).toThrow(/vide/i);
  });

  it('compte les tickets de l\'instantané', () => {
    expect(snapshotTicketCount(buildSaleSnapshot(cart, soiree))).toBe(3);
  });
});

describe('relecture d\'un instantané venu de la base', () => {
  const stored = JSON.stringify(buildSaleSnapshot(cart, soiree));

  it('relit ce qui a été écrit', () => {
    expect(parseSaleSnapshot(stored, 'v1', 22_000)).toEqual(buildSaleSnapshot(cart, soiree));
  });

  it.each([
    ['JSON invalide', '{pas du json', /JSON/i],
    ['instantané vide', 'null', /vide/i],
    ['sorte inconnue', '{"kind":"receipt","activityName":"X","lines":[]}', /sorte/i],
    ['soirée absente', '{"kind":"sale","lines":[]}', /soirée/i],
    ['aucune ligne', '{"kind":"sale","activityName":"X","lines":[]}', /ligne/i],
    [
      'quantité non entière',
      '{"kind":"sale","activityName":"X","lines":[{"ticketTypeId":"t","label":"VIP","unitPrice":1000,"quantity":1.5}]}',
      /quantité/i,
    ],
    [
      'prix non numérique',
      '{"kind":"sale","activityName":"X","lines":[{"ticketTypeId":"t","label":"VIP","unitPrice":"mille","quantity":1}]}',
      /prix/i,
    ],
    [
      'libellé absent',
      '{"kind":"sale","activityName":"X","lines":[{"ticketTypeId":"t","unitPrice":1000,"quantity":1}]}',
      /libellé/i,
    ],
  ])('refuse %s plutôt que d\'imprimer n\'importe quoi', (_why, raw, message) => {
    expect(() => parseSaleSnapshot(raw, 'v1', 1_000)).toThrow(message);
  });

  it('refuse un instantané dont les lignes ne font pas le total encaissé', () => {
    // Le total est une colonne gelée : s'il ne tombe pas sur la somme des lignes, l'une des deux
    // a été trafiquée, et on ne sait pas laquelle.
    expect(() => parseSaleSnapshot(stored, 'v1', 21_000)).toThrow(/total/i);
  });

  it('nomme la vente dans le message, pour qu\'on retrouve la ligne en base', () => {
    expect(() => parseSaleSnapshot('{pas du json', 'v-42', 0)).toThrow(/v-42/);
  });
});

describe('numéro de vente', () => {
  it('porte le code du poste, parce que deux caisses hors ligne comptent chacune de leur côté', () => {
    expect(formatSaleNumber('P2', 42)).toBe('P2-0042');
    expect(formatSaleNumber('ENTREE', 7)).toBe('ENTREE-0007');
    expect(formatSaleNumber('P1', 12_345)).toBe('P1-12345');
  });

  it('écrit un QR distinct de celui des reçus d\'inscription', () => {
    const payload = saleQrPayload({ postCode: 'P2', number: 42, id: 'abc-123' });
    expect(payload).toBe('ACTIO:V:P2-0042:abc-123');
    expect(payload.startsWith('ACTIO:V:')).toBe(true);
  });
});
