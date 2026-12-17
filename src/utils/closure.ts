import { TicketType } from '../types';
import { isSaleVoided, PaymentType, Sale } from './sales';

/**
 * La clôture d'un poste : « combien de chaque type a-t-on vendu, et combien faut-il remettre ? ».
 *
 * Module PUR : il prend les ventes et les catégories, il rend des totaux. Aucune base, aucun DOM,
 * aucune mise en forme — c'est le calcul qu'on relira à 4 h du matin, fatigué, devant une liasse
 * de billets, et il doit pouvoir se vérifier à la main.
 *
 * Tout est agrégé depuis les INSTANTANÉS GELÉS des ventes (D32), jamais depuis les catégories
 * vivantes : une catégorie renommée, repricée ou supprimée après coup ne change pas ce qui a été
 * encaissé. Les catégories ne servent qu'à deux choses ici : l'ordre d'affichage, et le compte des
 * souches reçues (D60).
 */

/** Une ligne de clôture : une catégorie À UN PRIX DONNÉ. */
export interface ClosureLine {
  ticketTypeId: string;
  label: string;
  unitPrice: number;
  quantity: number;
  revenue: number;
}

/** Rapprochement des souches : ce qu'on a reçu, ce qu'on a vendu, ce qui doit rester en main. */
export interface ClosureStock {
  ticketTypeId: string;
  label: string;
  receivedQty: number;
  sold: number;
  remaining: number;
}

export interface Closure {
  lines: readonly ClosureLine[];
  stock: readonly ClosureStock[];
  ticketCount: number;
  total: number;
  byPayment: Record<PaymentType, number>;
  /** Ce que le vendeur remet de la main à la main : les espèces seules (D56). */
  cashToRemit: number;
  saleCount: number;
  voidedCount: number;
  voidedTotal: number;
}

/** Clé de regroupement : une catégorie vendue à deux prix différents fait deux lignes. */
const lineKey = (ticketTypeId: string, unitPrice: number): string => `${ticketTypeId}@${unitPrice}`;

const EMPTY_PAYMENTS = (): Record<PaymentType, number> => ({ wave: 0, cash: 0, orange_money: 0 });

/**
 * Agrège les ventes d'un poste pour une soirée.
 *
 * Les ventes annulées sont EXCLUES de tout ce qui se compte (tickets, chiffre, espèces à remettre,
 * souches consommées) et chiffrées à part : une annulation doit se voir, parce qu'elle explique
 * l'écart entre le rouleau de tickets entamé et la caisse.
 */
export const summarizeSales = (sales: readonly Sale[], ticketTypes: readonly TicketType[]): Closure => {
  const byPayment = EMPTY_PAYMENTS();
  const lineByKey = new Map<string, ClosureLine>();
  const soldByType = new Map<string, number>();
  let ticketCount = 0;
  let total = 0;
  let saleCount = 0;
  let voidedCount = 0;
  let voidedTotal = 0;

  for (const sale of sales) {
    if (isSaleVoided(sale)) {
      voidedCount += 1;
      voidedTotal += sale.total;
      continue;
    }

    saleCount += 1;
    total += sale.total;
    byPayment[sale.paymentType] += sale.total;

    for (const line of sale.snapshot.lines) {
      ticketCount += line.quantity;
      soldByType.set(line.ticketTypeId, (soldByType.get(line.ticketTypeId) ?? 0) + line.quantity);

      const key = lineKey(line.ticketTypeId, line.unitPrice);
      const previous = lineByKey.get(key);
      // Immuable : on remplace l'entrée, on ne modifie pas celle qui est déjà rangée.
      lineByKey.set(key, {
        ticketTypeId: line.ticketTypeId,
        label: line.label,
        unitPrice: line.unitPrice,
        quantity: (previous?.quantity ?? 0) + line.quantity,
        revenue: (previous?.revenue ?? 0) + line.quantity * line.unitPrice,
      });
    }
  }

  /*
   * Ordre d'affichage : celui des catégories réglées avant la soirée, qui est aussi celui des
   * boutons de la caisse. Une catégorie supprimée depuis n'a plus de rang : elle passe à la fin
   * plutôt que de disparaître, parce que son argent, lui, est bien dans la caisse.
   */
  const rankById = new Map(ticketTypes.map((t, index) => [t.id, index]));
  const rankOf = (ticketTypeId: string): number => rankById.get(ticketTypeId) ?? Number.MAX_SAFE_INTEGER;

  const lines = [...lineByKey.values()].sort(
    (a, b) => rankOf(a.ticketTypeId) - rankOf(b.ticketTypeId) || b.unitPrice - a.unitPrice
  );

  const stock = ticketTypes
    .filter((type) => type.receivedQty !== undefined)
    .map((type) => {
      const sold = soldByType.get(type.id) ?? 0;
      return {
        ticketTypeId: type.id,
        label: type.label,
        receivedQty: type.receivedQty as number,
        sold,
        remaining: (type.receivedQty as number) - sold,
      };
    });

  return {
    lines,
    stock,
    ticketCount,
    total,
    byPayment,
    cashToRemit: byPayment.cash,
    saleCount,
    voidedCount,
    voidedTotal,
  };
};
