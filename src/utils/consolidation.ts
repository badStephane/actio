import { ClosureLine, Closure } from './closure';
import { CashPost } from './cashPost';
import { ImportedClosure } from './importedClosures';
import { PaymentType } from './sales';

/**
 * La consolidation de fin de soirée : trois entrées, trois caisses, un seul chiffre à remettre.
 *
 * Module PUR. Il n'additionne que des AGRÉGATS (D57) : de ce poste il prend sa clôture calculée,
 * des autres il prend leur fiche telle qu'elle a été reçue. Aucune vente étrangère n'entre jamais
 * dans cette base, donc aucune numérotation étrangère non plus.
 *
 * Deux lignes ne fusionnent que si elles portent le MÊME identifiant de catégorie ET le MÊME prix.
 * C'est volontairement strict : un poste qui a vendu le VIP 8 000 là où les autres le vendaient
 * 10 000 doit apparaître sur sa propre ligne, parce que c'est un écart de réglage à expliquer, pas
 * un détail à lisser (R13).
 */

export interface ConsolidatedPost {
  postCode: string;
  postLabel: string;
  ticketCount: number;
  total: number;
  cashToRemit: number;
  saleCount: number;
  voidedCount: number;
  /** Vrai pour le poste où l'on se trouve : son chiffre vient de ses ventes, pas d'un fichier. */
  isOwn: boolean;
}

export interface Consolidation {
  posts: readonly ConsolidatedPost[];
  lines: readonly ClosureLine[];
  ticketCount: number;
  total: number;
  byPayment: Record<PaymentType, number>;
  cashToRemit: number;
  saleCount: number;
  voidedCount: number;
  voidedTotal: number;
}

const lineKey = (ticketTypeId: string, unitPrice: number): string => `${ticketTypeId}@${unitPrice}`;

/**
 * @param own Clôture de CE poste, recalculée depuis ses ventes.
 * @param post Identité de ce poste.
 * @param imported Fiches reçues des autres postes.
 * @param activityId Soirée consolidée. OBLIGATOIRE : une fiche d'une autre nuit ne doit jamais
 *   s'additionner, et ce filtre est le dernier rempart si l'appelant se trompe de liste.
 */
export const consolidate = (
  own: Closure,
  post: CashPost,
  imported: readonly ImportedClosure[],
  activityId: string
): Consolidation => {
  const relevant = imported.filter((entry) => entry.sheet.activityId === activityId);

  const posts: ConsolidatedPost[] = [
    {
      postCode: post.code,
      postLabel: post.label,
      ticketCount: own.ticketCount,
      total: own.total,
      cashToRemit: own.cashToRemit,
      saleCount: own.saleCount,
      voidedCount: own.voidedCount,
      isOwn: true,
    },
    ...relevant
      .map(({ sheet }) => ({
        postCode: sheet.postCode,
        postLabel: sheet.postLabel,
        ticketCount: sheet.ticketCount,
        total: sheet.total,
        cashToRemit: sheet.cashToRemit,
        saleCount: sheet.saleCount,
        voidedCount: sheet.voidedCount,
        isOwn: false,
      }))
      .sort((a, b) => a.postCode.localeCompare(b.postCode)),
  ];

  const lineByKey = new Map<string, ClosureLine>();
  const addLines = (lines: readonly ClosureLine[]): void => {
    for (const line of lines) {
      const key = lineKey(line.ticketTypeId, line.unitPrice);
      const previous = lineByKey.get(key);
      lineByKey.set(key, {
        ticketTypeId: line.ticketTypeId,
        label: line.label,
        unitPrice: line.unitPrice,
        quantity: (previous?.quantity ?? 0) + line.quantity,
        revenue: (previous?.revenue ?? 0) + line.revenue,
      });
    }
  };
  addLines(own.lines);
  for (const entry of relevant) addLines(entry.sheet.lines);

  const byPayment: Record<PaymentType, number> = {
    cash: own.byPayment.cash,
    wave: own.byPayment.wave,
    orange_money: own.byPayment.orange_money,
  };
  for (const { sheet } of relevant) {
    byPayment.cash += sheet.byPayment.cash;
    byPayment.wave += sheet.byPayment.wave;
    byPayment.orange_money += sheet.byPayment.orange_money;
  }

  const sum = (pick: (entry: ImportedClosure) => number): number =>
    relevant.reduce((total, entry) => total + pick(entry), 0);

  return {
    posts,
    // Même ordre que la clôture d'un poste : par prix décroissant à identifiant égal.
    lines: [...lineByKey.values()].sort(
      (a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId) || b.unitPrice - a.unitPrice
    ),
    ticketCount: own.ticketCount + sum((e) => e.sheet.ticketCount),
    total: own.total + sum((e) => e.sheet.total),
    byPayment,
    cashToRemit: own.cashToRemit + sum((e) => e.sheet.cashToRemit),
    saleCount: own.saleCount + sum((e) => e.sheet.saleCount),
    voidedCount: own.voidedCount + sum((e) => e.sheet.voidedCount),
    voidedTotal: own.voidedTotal + sum((e) => e.sheet.voidedTotal),
  };
};
