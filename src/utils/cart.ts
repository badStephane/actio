import { TicketType } from '../types';
import { parseAmountXof } from './amount';

/**
 * Le panier de la caisse : ce que le client prend avant qu'on encaisse.
 *
 * Module PUR — ni base, ni DOM, ni mise en forme. Il ne connaît ni la soirée, ni le poste, ni le
 * mode de paiement : seulement des lignes et des totaux. Toute opération rend un NOUVEAU panier,
 * l'appelant garde l'ancien intact (c'est ce qui rend l'annulation de frappe gratuite).
 *
 * Les libellés et les prix sont RECOPIÉS dans la ligne dès l'ajout : si le prix du VIP change
 * pendant la soirée, le panier en cours garde celui qu'on a annoncé au client.
 */

/** Un doigt resté appuyé sur un bouton ne doit pas vendre dix mille tickets. */
export const MAX_LINE_QUANTITY = 999;

export interface CartLine {
  readonly ticketTypeId: string;
  readonly label: string;
  readonly unitPrice: number;
  readonly quantity: number;
}

export type Cart = readonly CartLine[];

export const EMPTY_CART: Cart = Object.freeze([]);

/** Quantité saisie ou cliquée : un entier, jamais rattrapé en silence. */
const assertQuantity = (quantity: number, allowZero: boolean): void => {
  const floor = allowZero ? 0 : 1;
  if (!Number.isInteger(quantity) || quantity < floor) {
    throw new Error(`Quantité invalide : ${String(quantity)}.`);
  }
};

const cap = (quantity: number): number => Math.min(quantity, MAX_LINE_QUANTITY);

/**
 * Prix unitaire : entier XOF (H5). Un prix décimal en base est un défaut, pas une valeur à
 * arrondir sur le ticket d'un client.
 */
const assertUnitPrice = (type: TicketType): void => {
  if (parseAmountXof(type.unitPrice) === null) {
    throw new Error(`Prix unitaire invalide pour « ${type.label} » : ${String(type.unitPrice)}.`);
  }
};

/** Ajoute `step` tickets de ce type, ou incrémente la ligne qui existe déjà. */
export const addTicket = (cart: Cart, type: TicketType, step = 1): Cart => {
  assertQuantity(step, false);
  assertUnitPrice(type);
  const existing = cart.find((line) => line.ticketTypeId === type.id);
  if (existing) {
    return cart.map((line) =>
      line.ticketTypeId === type.id ? { ...line, quantity: cap(line.quantity + step) } : line
    );
  }
  return [
    ...cart,
    { ticketTypeId: type.id, label: type.label, unitPrice: type.unitPrice, quantity: cap(step) },
  ];
};

/** Pose la quantité d'une ligne. Zéro retire la ligne : c'est la correction la plus courante. */
export const setQuantity = (cart: Cart, ticketTypeId: string, quantity: number): Cart => {
  assertQuantity(quantity, true);
  if (quantity === 0) return removeTicket(cart, ticketTypeId);
  return cart.map((line) =>
    line.ticketTypeId === ticketTypeId ? { ...line, quantity: cap(quantity) } : line
  );
};

export const removeTicket = (cart: Cart, ticketTypeId: string): Cart =>
  cart.filter((line) => line.ticketTypeId !== ticketTypeId);

export const cartTotal = (cart: Cart): number =>
  cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

/** Des tickets, pas des lignes : « 7 tickets » est ce que le client tient dans la main. */
export const cartTicketCount = (cart: Cart): number =>
  cart.reduce((count, line) => count + line.quantity, 0);

export const isCartEmpty = (cart: Cart): boolean => cart.length === 0;

/**
 * Ce que l'écran affiche sous le total quand l'opérateur saisit le montant remis (D59).
 * Rien n'est enregistré : c'est une aide au comptage, pas une donnée comptable.
 */
export type ChangeState =
  | { status: 'none' }
  | { status: 'invalid' }
  | { status: 'short'; missing: number }
  | { status: 'exact' }
  | { status: 'change'; due: number };

/**
 * Lit le montant remis et dit ce qu'il faut rendre.
 *
 * Une saisie illisible est REFUSÉE, jamais devinée : `parseAmountXof` écarte déjà les
 * séparateurs ambigus qui avaient coûté cher à l'import (QA-02).
 */
export const changeFor = (total: number, givenRaw: string): ChangeState => {
  const trimmed = givenRaw.trim();
  if (trimmed.length === 0) return { status: 'none' };
  const given = parseAmountXof(trimmed);
  if (given === null) return { status: 'invalid' };
  if (given < total) return { status: 'short', missing: total - given };
  return given === total ? { status: 'exact' } : { status: 'change', due: given - total };
};
