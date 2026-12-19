import { Activity, Registration } from '../types';
import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoSales } from './demo';
import { Cart, cartTotal } from './cart';
import { CashPost, isPostCode } from './cashPost';
import {
  buildSaleSnapshot,
  formatSaleNumber,
  parseSaleSnapshot,
  SaleSnapshot,
  snapshotTicketCount,
} from './saleSnapshot';
import { assertWritable } from './writeLock';

/**
 * Les ventes de la caisse : des pièces comptables, pas des vues sur la soirée.
 *
 * Trois règles portent le module, et chacune est tenue par le schéma (migration 15) :
 * - un numéro en série, unique dans CETTE base, jamais réutilisé ; le code du poste le rend
 *   unique sur la soirée alors que chaque caisse compte de son côté, hors ligne (D54) ;
 * - l'instantané et les colonnes d'agrégat sont gelés : changer un prix demain ne réécrit pas
 *   le ticket remis cette nuit (D32) ;
 * - une vente ne se modifie pas, elle s'ANNULE (D53) : la ligne reste, sort des totaux, et
 *   compte dans les annulations de la clôture.
 */

export type PaymentType = Registration['paymentType'];

const PAYMENT_TYPES: readonly PaymentType[] = ['wave', 'cash', 'orange_money'];

export interface Sale {
  id: string;
  number: number;
  /** Recopié et gelé : changer le code du poste demain ne renumérote pas la nuit d'hier. */
  postCode: string;
  activityId: string;
  snapshot: SaleSnapshot;
  paymentType: PaymentType;
  total: number;
  soldAt: number;
  printCount: number;
  /** Non nul = vente annulée. Elle reste en base, hors des totaux. */
  voidedAt: number | null;
  voidReason: string | null;
}

interface Row {
  id: string;
  number: number;
  post_code: string;
  activity_id: string;
  snapshot: string;
  payment_type: PaymentType;
  total: number;
  sold_at: number;
  print_count: number;
  voided_at: number | null;
  void_reason: string | null;
}

const COLUMNS =
  'id, number, post_code, activity_id, snapshot, payment_type, total, sold_at, print_count, voided_at, void_reason';

const rowToSale = (r: Row): Sale => ({
  id: r.id,
  number: r.number,
  postCode: r.post_code,
  activityId: r.activity_id,
  // Le total est relu AVEC l'instantané : si les lignes ne le font pas, la vente le dit.
  snapshot: parseSaleSnapshot(r.snapshot, r.id, r.total),
  paymentType: PAYMENT_TYPES.includes(r.payment_type) ? r.payment_type : 'cash',
  total: r.total,
  soldAt: r.sold_at,
  printCount: r.print_count,
  voidedAt: r.voided_at,
  voidReason: r.void_reason,
});

/** « Vente n° E1-0042 · 7 tickets · 31 000 F » : ce que l'historique doit donner à lire. */
const summaryFor = (sale: Sale): string =>
  `Vente n° ${formatSaleNumber(sale.postCode, sale.number)} · ${snapshotTicketCount(sale.snapshot)} ticket(s)` +
  ` · ${new Intl.NumberFormat('fr-FR').format(sale.total)} F`;

export const isSaleVoided = (sale: Sale): boolean => sale.voidedAt !== null;

/** Une vente déjà imprimée une fois : toute impression suivante porte la mention DUPLICATA. */
export const isDuplicateSaleCopy = (sale: Sale): boolean => sale.printCount > 0;

export const getSaleById = async (id: string): Promise<Sale | null> => {
  if (DEMO_MODE) return demoSales.find((s) => s.id === id) ?? null;
  const db = await getDb();
  const rows = await db.select<Row[]>(`SELECT ${COLUMNS} FROM sales WHERE id = $1 LIMIT 1`, [id]);
  return rows.length > 0 ? rowToSale(rows[0]) : null;
};

/** Entrée de la vérification au guichet : le numéro seul, l'index UNIQUE sert la requête. */
export const getSaleByNumber = async (number: number): Promise<Sale | null> => {
  if (!Number.isInteger(number) || number < 1) return null;
  if (DEMO_MODE) return demoSales.find((s) => s.number === number) ?? null;
  const db = await getDb();
  const rows = await db.select<Row[]>(`SELECT ${COLUMNS} FROM sales WHERE number = $1 LIMIT 1`, [number]);
  return rows.length > 0 ? rowToSale(rows[0]) : null;
};

/**
 * Les ventes d'une soirée, la plus récente d'abord. Annulations COMPRISES : le bandeau de la
 * caisse doit les montrer barrées, sinon l'opérateur croit avoir raté son annulation.
 */
export const listSales = async (activityId: string, limit = 20): Promise<Sale[]> => {
  if (DEMO_MODE) {
    return [...demoSales]
      .filter((s) => s.activityId === activityId)
      .sort((a, b) => b.soldAt - a.soldAt)
      .slice(0, limit);
  }
  const db = await getDb();
  const rows = await db.select<Row[]>(
    `SELECT ${COLUMNS} FROM sales WHERE activity_id = $1 ORDER BY sold_at DESC, number DESC LIMIT $2`,
    [activityId, limit]
  );
  return rows.map(rowToSale);
};

/**
 * TOUTES les ventes d'une soirée sur ce poste, annulations comprises, pour la clôture.
 *
 * Sans limite, à dessein : une clôture qui s'arrêterait aux 20 dernières ventes serait fausse, et
 * fausse en silence. Une nuit compte quelques centaines de ventes — l'agrégation tient en mémoire
 * sans peine, et la clôture reste un calcul qu'on peut refaire à la main.
 */
export const listAllSales = async (activityId: string): Promise<Sale[]> => {
  if (DEMO_MODE) {
    return [...demoSales].filter((s) => s.activityId === activityId).sort((a, b) => a.number - b.number);
  }
  const db = await getDb();
  const rows = await db.select<Row[]>(
    `SELECT ${COLUMNS} FROM sales WHERE activity_id = $1 ORDER BY number ASC`,
    [activityId]
  );
  return rows.map(rowToSale);
};

/**
 * Allocation du numéro en UNE instruction : en SQLite une instruction s'exécute dans sa propre
 * transaction implicite, donc le MAX et l'INSERT ne peuvent pas s'entrelacer. Même raisonnement
 * que l'émission d'un reçu, et l'index UNIQUE sur `number` reste le dernier filet.
 */
const INSERT_SQL = `INSERT INTO sales (id, number, post_code, activity_id, snapshot, payment_type, total, sold_at)
  SELECT $1, COALESCE(MAX(number), 0) + 1, $2, $3, $4, $5, $6, $7 FROM sales`;

export interface NewSale {
  activity: Activity;
  post: CashPost;
  cart: Cart;
  paymentType: PaymentType;
}

/**
 * Encaisse le panier : écrit la vente, rend la pièce telle qu'elle est en base.
 *
 * Tout ce qui ne peut pas se rattraper est refusé AVANT l'écriture, avec un message que
 * l'opérateur comprend : une soirée qui n'en est pas une, un poste non réglé, un panier vide.
 * Rien n'est deviné — une caisse qui invente un code de poste produit une clôture infalsifiable.
 */
export const createSale = async ({ activity, post, cart, paymentType }: NewSale): Promise<Sale> => {
  assertWritable();
  if (activity.kind !== 'billetterie') {
    throw new Error(`« ${activity.name} » n'est pas une soirée : la caisse ne peut rien y encaisser.`);
  }
  if (!isPostCode(post.code)) {
    throw new Error('Poste de caisse non réglé : enregistrez son code avant d\'encaisser.');
  }
  if (!PAYMENT_TYPES.includes(paymentType)) {
    throw new Error(`Mode de paiement inconnu : ${String(paymentType)}.`);
  }

  // Lève sur un panier vide : une vente sans ligne n'existe pas.
  const snapshot = buildSaleSnapshot(cart, activity);
  const id = crypto.randomUUID();
  const total = cartTotal(cart);
  const soldAt = Date.now();

  if (DEMO_MODE) {
    const number = demoSales.reduce((max, s) => Math.max(max, s.number), 0) + 1;
    const sale: Sale = {
      id,
      number,
      postCode: post.code,
      activityId: activity.id,
      snapshot,
      paymentType,
      total,
      soldAt,
      printCount: 0,
      voidedAt: null,
      voidReason: null,
    };
    demoSales.push(sale);
    await logEvent('created', 'sale', id, summaryFor(sale), { number, total, paymentType });
    return sale;
  }

  const db = await getDb();
  await db.execute(INSERT_SQL, [
    id,
    post.code,
    activity.id,
    JSON.stringify(snapshot),
    paymentType,
    total,
    soldAt,
  ]);
  const stored = await getSaleById(id);
  if (!stored) {
    throw new Error("La vente n'a pas pu être enregistrée. Aucun numéro n'a été consommé.");
  }
  await logEvent('created', 'sale', stored.id, summaryFor(stored), {
    number: stored.number,
    total: stored.total,
    paymentType: stored.paymentType,
  });
  return stored;
};

/** Pourquoi la vente est annulée : court, mais obligatoire — « annulée » sans raison n'explique rien. */
export const MAX_VOID_REASON_CHARS = 120;

/**
 * Annule une vente. Rend une NOUVELLE vente, l'appelant garde l'ancienne intacte.
 *
 * Idempotent : réannuler rend la vente telle quelle, sans réécrire la date ni rejournaliser.
 * Un double clic sur « Annuler » à 2 h du matin ne doit pas produire deux lignes d'historique.
 */
export const voidSale = async (sale: Sale, reason: string): Promise<Sale> => {
  assertWritable();
  if (isSaleVoided(sale)) return sale;
  const trimmed = reason.trim().slice(0, MAX_VOID_REASON_CHARS);
  if (trimmed.length === 0) throw new Error("Indiquez la raison de l'annulation.");

  const voidedAt = Date.now();
  const voided: Sale = { ...sale, voidedAt, voidReason: trimmed };

  if (DEMO_MODE) {
    const i = demoSales.findIndex((s) => s.id === sale.id);
    if (i !== -1) demoSales[i] = voided;
  } else {
    const db = await getDb();
    await db.execute(
      'UPDATE sales SET voided_at = $1, void_reason = $2 WHERE id = $3 AND voided_at IS NULL',
      [voidedAt, trimmed, sale.id]
    );
  }
  await logEvent('voided', 'sale', sale.id, `${summaryFor(sale)} — annulée`, {
    number: sale.number,
    total: sale.total,
    reason: trimmed,
  });
  return voided;
};

/**
 * Compte une impression et la journalise : `printed` la première fois, `reprinted` ensuite.
 *
 * Le compteur compte la TENTATIVE, pas la feuille : aucune plateforme ne dit si l'opérateur a
 * annulé le dialogue (D50). Rend une nouvelle vente, l'appelant garde l'ancienne.
 */
export const markSalePrinted = async (sale: Sale): Promise<Sale> => {
  const updated: Sale = { ...sale, printCount: sale.printCount + 1 };

  if (DEMO_MODE) {
    const i = demoSales.findIndex((s) => s.id === sale.id);
    if (i !== -1) demoSales[i] = updated;
  } else {
    const db = await getDb();
    await db.execute('UPDATE sales SET print_count = print_count + 1 WHERE id = $1', [sale.id]);
  }

  const isDuplicate = updated.printCount > 1;
  await logEvent(isDuplicate ? 'reprinted' : 'printed', 'sale', sale.id, summaryFor(updated), {
    number: updated.number,
    copy: updated.printCount,
  });
  return updated;
};
