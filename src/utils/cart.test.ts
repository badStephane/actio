import { describe, expect, it } from 'vitest';
import { TicketType } from '../types';
import {
  addTicket,
  cartTicketCount,
  cartTotal,
  changeFor,
  EMPTY_CART,
  MAX_LINE_QUANTITY,
  removeTicket,
  setQuantity,
} from './cart';

const type = (id: string, label: string, unitPrice: number): TicketType => ({
  id,
  activityId: 'soiree-1',
  label,
  unitPrice,
  color: '#2563eb',
  sortOrder: 0,
  createdAt: 1,
});

const VIP = type('t-vip', 'VIP', 10_000);
const ORDINAIRE = type('t-ord', 'Ordinaire', 2_000);
const SACRE = type('t-sac', 'Sacré', 3_000);

describe('panier : ajout et retrait', () => {
  it('ajoute une première ligne avec la quantité 1', () => {
    const cart = addTicket(EMPTY_CART, VIP);
    expect(cart).toEqual([{ ticketTypeId: 't-vip', label: 'VIP', unitPrice: 10_000, quantity: 1 }]);
  });

  it('incrémente la ligne existante au lieu de la dupliquer', () => {
    const cart = addTicket(addTicket(EMPTY_CART, VIP), VIP);
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(2);
  });

  it('ne mute jamais le panier reçu', () => {
    const before = addTicket(EMPTY_CART, VIP);
    const after = addTicket(before, VIP);
    expect(before[0].quantity).toBe(1);
    expect(after).not.toBe(before);
  });

  it("garde l'ordre d'ajout, pour que l'opérateur retrouve sa ligne où il l'a posée", () => {
    const cart = addTicket(addTicket(addTicket(EMPTY_CART, SACRE), VIP), ORDINAIRE);
    expect(cart.map((l) => l.label)).toEqual(['Sacré', 'VIP', 'Ordinaire']);
  });

  it('retire une ligne sans toucher aux autres', () => {
    const cart = removeTicket(addTicket(addTicket(EMPTY_CART, VIP), ORDINAIRE), 't-vip');
    expect(cart.map((l) => l.label)).toEqual(['Ordinaire']);
  });

  it('ignore le retrait d\'une ligne absente', () => {
    const cart = addTicket(EMPTY_CART, VIP);
    expect(removeTicket(cart, 'inconnu')).toEqual(cart);
  });

  it('plafonne la quantité : un doigt resté appuyé ne vend pas 10 000 tickets', () => {
    const cart = addTicket(EMPTY_CART, VIP, MAX_LINE_QUANTITY + 50);
    expect(cart[0].quantity).toBe(MAX_LINE_QUANTITY);
  });

  it('refuse un pas de quantité qui n\'est pas un entier positif', () => {
    expect(() => addTicket(EMPTY_CART, VIP, 0)).toThrow();
    expect(() => addTicket(EMPTY_CART, VIP, -2)).toThrow();
    expect(() => addTicket(EMPTY_CART, VIP, 1.5)).toThrow();
  });

  it('refuse un prix unitaire qui n\'est pas un entier XOF', () => {
    expect(() => addTicket(EMPTY_CART, type('t-x', 'Bancal', 1_500.5))).toThrow(/prix/i);
    expect(() => addTicket(EMPTY_CART, type('t-x', 'Bancal', -1))).toThrow(/prix/i);
  });

  it('accepte un ticket gratuit (invitation)', () => {
    expect(addTicket(EMPTY_CART, type('t-inv', 'Invitation', 0))[0].unitPrice).toBe(0);
  });
});

describe('panier : quantité posée directement', () => {
  it('remplace la quantité de la ligne', () => {
    const cart = setQuantity(addTicket(EMPTY_CART, ORDINAIRE), 't-ord', 7);
    expect(cart[0].quantity).toBe(7);
  });

  it('retire la ligne quand la quantité tombe à zéro', () => {
    const cart = setQuantity(addTicket(addTicket(EMPTY_CART, VIP), ORDINAIRE), 't-vip', 0);
    expect(cart.map((l) => l.label)).toEqual(['Ordinaire']);
  });

  it('plafonne et refuse les quantités illisibles', () => {
    const cart = addTicket(EMPTY_CART, VIP);
    expect(setQuantity(cart, 't-vip', MAX_LINE_QUANTITY + 1)[0].quantity).toBe(MAX_LINE_QUANTITY);
    expect(() => setQuantity(cart, 't-vip', -1)).toThrow();
    expect(() => setQuantity(cart, 't-vip', 2.5)).toThrow();
  });
});

describe('totaux du panier', () => {
  const cart = setQuantity(
    setQuantity(addTicket(addTicket(addTicket(EMPTY_CART, VIP), ORDINAIRE), SACRE), 't-vip', 2),
    't-ord',
    4
  );

  it('additionne quantité × prix unitaire', () => {
    // 2 VIP (20 000) + 4 ordinaires (8 000) + 1 sacré (3 000)
    expect(cartTotal(cart)).toBe(31_000);
  });

  it('compte les tickets, pas les lignes', () => {
    expect(cartTicketCount(cart)).toBe(7);
  });

  it('rend 0 sur un panier vide', () => {
    expect(cartTotal(EMPTY_CART)).toBe(0);
    expect(cartTicketCount(EMPTY_CART)).toBe(0);
  });
});

describe('rendu de monnaie', () => {
  it('ne dit rien tant que rien n\'est saisi', () => {
    expect(changeFor(31_000, '')).toEqual({ status: 'none' });
    expect(changeFor(31_000, '   ')).toEqual({ status: 'none' });
  });

  it('refuse une saisie illisible plutôt que de deviner', () => {
    expect(changeFor(31_000, '31,000')).toEqual({ status: 'invalid' });
    expect(changeFor(31_000, 'beaucoup')).toEqual({ status: 'invalid' });
  });

  it('dit ce qui manque quand le client n\'a pas assez', () => {
    expect(changeFor(31_000, '30 000')).toEqual({ status: 'short', missing: 1_000 });
  });

  it('dit « compte juste » sur un montant exact', () => {
    expect(changeFor(31_000, '31 000')).toEqual({ status: 'exact' });
  });

  it('calcule le rendu, suffixes et espaces insécables compris', () => {
    expect(changeFor(31_000, '50 000 F')).toEqual({ status: 'change', due: 19_000 });
  });

  it('traite un panier gratuit comme un compte juste', () => {
    expect(changeFor(0, '0')).toEqual({ status: 'exact' });
  });
});
