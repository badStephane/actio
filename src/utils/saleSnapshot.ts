import { Activity } from '../types';
import { Cart } from './cart';

/**
 * L'instantané d'une vente : ce qui a été imprimé, gelé.
 *
 * Même règle que le reçu d'inscription (D32) : une vente ne relit JAMAIS la soirée ni les
 * catégories de tickets. Renommer « VIP » ou changer son prix demain ne réécrit pas le papier
 * remis cette nuit. Le module est PUR : les lectures et écritures vivent dans `sales.ts`.
 *
 * Ce qui sert à AGRÉGER (total, mode de paiement, poste, horodatage) vit en colonnes, gelées par
 * le déclencheur de la migration 15. L'instantané ne porte que le reste : la soirée et le détail
 * des lignes.
 */

export interface SaleSnapshotLine {
  /** Recopié, pas contraint : la catégorie peut être supprimée après la vente. */
  readonly ticketTypeId: string;
  readonly label: string;
  readonly unitPrice: number;
  readonly quantity: number;
}

export interface SaleSnapshot {
  /** Discriminant : un instantané de vente ne doit pas pouvoir se lire comme un reçu. */
  readonly kind: 'sale';
  readonly activityName: string;
  readonly activityDate?: string;
  readonly lines: readonly SaleSnapshotLine[];
}

/** Ce qui sera imprimé, extrait du panier une seule fois. */
export const buildSaleSnapshot = (cart: Cart, activity: Activity): SaleSnapshot => {
  if (cart.length === 0) throw new Error('Panier vide : il n\'y a rien à encaisser.');
  return {
    kind: 'sale',
    activityName: activity.name,
    ...(activity.eventDate ? { activityDate: activity.eventDate } : {}),
    lines: cart.map((line) => ({
      ticketTypeId: line.ticketTypeId,
      label: line.label,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
    })),
  };
};

export const snapshotTicketCount = (snapshot: SaleSnapshot): number =>
  snapshot.lines.reduce((count, line) => count + line.quantity, 0);

export const snapshotTotal = (snapshot: SaleSnapshot): number =>
  snapshot.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

const parseLine = (value: unknown, fail: (why: string) => never): SaleSnapshotLine => {
  if (typeof value !== 'object' || value === null) fail('ligne vide');
  const o = value as Record<string, unknown>;
  if (typeof o.ticketTypeId !== 'string') fail('ligne sans catégorie');
  if (typeof o.label !== 'string' || o.label.length === 0) fail('ligne sans libellé');
  if (typeof o.unitPrice !== 'number' || !Number.isInteger(o.unitPrice) || o.unitPrice < 0) {
    fail(`prix unitaire illisible sur « ${o.label} »`);
  }
  if (typeof o.quantity !== 'number' || !Number.isInteger(o.quantity) || o.quantity < 1) {
    fail(`quantité illisible sur « ${o.label} »`);
  }
  return {
    ticketTypeId: o.ticketTypeId as string,
    label: o.label as string,
    unitPrice: o.unitPrice as number,
    quantity: o.quantity as number,
  };
};

/**
 * L'instantané vient de la base : c'est une donnée externe, jamais supposée valide.
 *
 * `storedTotal` est le total encaissé, lu dans sa colonne. Les deux doivent tomber juste : si la
 * somme des lignes ne fait pas le total, l'un des deux a été trafiqué et on ne sait pas lequel —
 * une vente qui le dit vaut mieux qu'un ticket qui ment.
 */
export const parseSaleSnapshot = (raw: string, saleId: string, storedTotal: number): SaleSnapshot => {
  const fail = (why: string): never => {
    throw new Error(`Vente ${saleId} illisible : ${why}.`);
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail('instantané JSON invalide');
  }
  if (typeof parsed !== 'object' || parsed === null) return fail('instantané vide');

  const o = parsed as Record<string, unknown>;
  if (o.kind !== 'sale') fail(`sorte d'instantané inconnue (${String(o.kind)})`);
  if (typeof o.activityName !== 'string') fail('soirée absente de l\'instantané');
  if (o.activityDate !== undefined && typeof o.activityDate !== 'string') fail('date de soirée illisible');
  if (!Array.isArray(o.lines) || o.lines.length === 0) fail('aucune ligne');

  const snapshot: SaleSnapshot = {
    kind: 'sale',
    activityName: o.activityName as string,
    ...(o.activityDate === undefined ? {} : { activityDate: o.activityDate as string }),
    lines: (o.lines as unknown[]).map((line) => parseLine(line, fail)),
  };

  const sum = snapshotTotal(snapshot);
  if (sum !== storedTotal) {
    fail(`le total encaissé (${storedTotal}) ne correspond pas aux lignes (${sum})`);
  }
  return snapshot;
};

/**
 * « P2-0042 » : le code du poste rend le numéro unique sur la soirée, alors que le compteur
 * reste local à chaque caisse (D54). Pas de troncature du numéro : au-delà de 9 999 ventes, il
 * s'allonge plutôt que de recommencer.
 */
export const formatSaleNumber = (postCode: string, number: number): string =>
  `${postCode}-${String(number).padStart(4, '0')}`;

/**
 * Contenu du QR du ticket de caisse. Le préfixe `V` le distingue d'un reçu d'inscription (D58) :
 * un numéro `0042` existe des deux côtés, et montrer la mauvaise pièce serait pire que refuser.
 */
export const saleQrPayload = (sale: { postCode: string; number: number; id: string }): string =>
  `ACTIO:V:${formatSaleNumber(sale.postCode, sale.number)}:${sale.id}`;
