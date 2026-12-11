import { Registration } from '../types';
import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoReceipts } from './demo';

/**
 * Reçus de paiement : des pièces comptables, pas des vues sur l'inscription.
 *
 * Trois règles portent tout le module, et chacune est garantie par le schéma (migration 13) :
 * - un numéro en série, unique, jamais réutilisé, même si le reçu est détaché ensuite ;
 * - un paiement, un reçu : réémettre pour la même inscription rend le même numéro ;
 * - l'instantané est gelé. Corriger un montant demain ne réécrit pas le papier remis hier,
 *   donc un reçu ne relit JAMAIS la table des inscriptions.
 */

/** Valeurs figées au moment de l'émission. Tout ce qui s'imprime vient d'ici. */
export interface ReceiptSnapshot {
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  registrationDate: string;
  paymentType: Registration['paymentType'];
  amount: number;
  /** Copié, pas référencé : l'activité peut être renommée ou supprimée après l'émission. */
  activityName: string;
}

export interface Receipt {
  id: string;
  number: number;
  /** `null` quand l'inscription a été supprimée : le reçu survit, détaché. */
  registrationId: string | null;
  snapshot: ReceiptSnapshot;
  issuedAt: number;
  printCount: number;
}

interface Row {
  id: string;
  number: number;
  registration_id: string | null;
  snapshot: string;
  issued_at: number;
  print_count: number;
}

const COLUMNS = 'id, number, registration_id, snapshot, issued_at, print_count';

const SNAPSHOT_TEXT_FIELDS = ['firstName', 'lastName', 'phone', 'address', 'registrationDate', 'activityName'] as const;
const PAYMENT_TYPES: readonly Registration['paymentType'][] = ['wave', 'cash', 'orange_money'];

/**
 * L'instantané vient de la base : c'est une donnée externe, jamais supposée valide.
 * Un reçu illisible doit le dire plutôt que d'imprimer « undefined » sur du papier remis.
 */
const parseSnapshot = (raw: string, receiptId: string): ReceiptSnapshot => {
  const fail = (why: string): never => {
    throw new Error(`Reçu ${receiptId} illisible : ${why}.`);
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail('instantané JSON invalide');
  }
  if (typeof parsed !== 'object' || parsed === null) return fail('instantané vide');
  const o = parsed as Record<string, unknown>;
  for (const field of SNAPSHOT_TEXT_FIELDS) {
    if (typeof o[field] !== 'string') fail(`champ « ${field} » absent ou non textuel`);
  }
  if (typeof o.amount !== 'number' || !Number.isFinite(o.amount)) fail('montant absent ou non numérique');
  if (!PAYMENT_TYPES.includes(o.paymentType as Registration['paymentType'])) fail('mode de paiement inconnu');
  return {
    firstName: o.firstName as string,
    lastName: o.lastName as string,
    phone: o.phone as string,
    address: o.address as string,
    registrationDate: o.registrationDate as string,
    paymentType: o.paymentType as Registration['paymentType'],
    amount: o.amount as number,
    activityName: o.activityName as string,
  };
};

const rowToReceipt = (r: Row): Receipt => ({
  id: r.id,
  number: r.number,
  registrationId: r.registration_id,
  snapshot: parseSnapshot(r.snapshot, r.id),
  issuedAt: r.issued_at,
  printCount: r.print_count,
});

/** Ce qui sera imprimé, extrait de l'inscription une seule fois. */
export const buildSnapshot = (registration: Registration, activityName: string): ReceiptSnapshot => ({
  firstName: registration.firstName,
  lastName: registration.lastName,
  phone: registration.phone,
  address: registration.address,
  registrationDate: registration.registrationDate,
  paymentType: registration.paymentType,
  amount: registration.amount,
  activityName,
});

/** « 0012 » : un numéro de pièce comptable se lit et se classe. */
export const formatReceiptNumber = (number: number): string => String(number).padStart(4, '0');

const summaryFor = (receipt: Receipt): string =>
  `Reçu n° ${formatReceiptNumber(receipt.number)} · ${receipt.snapshot.lastName} ${receipt.snapshot.firstName}` +
  ` · ${new Intl.NumberFormat('fr-FR').format(receipt.snapshot.amount)} F`;

export const getReceiptById = async (id: string): Promise<Receipt | null> => {
  if (DEMO_MODE) return demoReceipts.find((r) => r.id === id) ?? null;
  const db = await getDb();
  const rows = await db.select<Row[]>(`SELECT ${COLUMNS} FROM receipts WHERE id = $1 LIMIT 1`, [id]);
  return rows.length > 0 ? rowToReceipt(rows[0]) : null;
};

/**
 * Lecture par numéro : c'est l'entrée de la vérification au guichet (lot 3). L'index UNIQUE sur
 * `number` sert la requête, donc aucune colonne ni migration en plus.
 */
export const getReceiptByNumber = async (number: number): Promise<Receipt | null> => {
  if (!Number.isInteger(number) || number < 1) return null;
  if (DEMO_MODE) return demoReceipts.find((r) => r.number === number) ?? null;
  const db = await getDb();
  const rows = await db.select<Row[]>(`SELECT ${COLUMNS} FROM receipts WHERE number = $1 LIMIT 1`, [number]);
  return rows.length > 0 ? rowToReceipt(rows[0]) : null;
};

export const getReceiptByRegistration = async (registrationId: string): Promise<Receipt | null> => {
  if (DEMO_MODE) return demoReceipts.find((r) => r.registrationId === registrationId) ?? null;
  const db = await getDb();
  const rows = await db.select<Row[]>(
    `SELECT ${COLUMNS} FROM receipts WHERE registration_id = $1 LIMIT 1`,
    [registrationId]
  );
  return rows.length > 0 ? rowToReceipt(rows[0]) : null;
};

/**
 * Allocation du numéro en UNE instruction : en SQLite une instruction s'exécute dans sa propre
 * transaction implicite, donc le MAX et l'INSERT ne peuvent pas s'entrelacer. Même raisonnement
 * que l'import en masse de storage.ts, et l'index UNIQUE sur `number` reste le dernier filet.
 */
const ISSUE_SQL = `INSERT INTO receipts (id, number, registration_id, snapshot, issued_at)
  SELECT $1, COALESCE(MAX(number), 0) + 1, $2, $3, $4 FROM receipts`;

/**
 * Émet le reçu d'une inscription, ou rend celui qui existe déjà.
 *
 * Réémettre ne consomme pas de numéro : un paiement n'a qu'un reçu, et l'index UNIQUE sur
 * `registration_id` le garantit même si deux clics partent en même temps.
 */
export const issueReceipt = async (registration: Registration, activityName: string): Promise<Receipt> => {
  const existing = await getReceiptByRegistration(registration.id);
  if (existing) return existing;

  const id = crypto.randomUUID();
  const snapshot = buildSnapshot(registration, activityName);
  const issuedAt = Date.now();

  if (DEMO_MODE) {
    const number = demoReceipts.reduce((max, r) => Math.max(max, r.number), 0) + 1;
    const issued: Receipt = { id, number, registrationId: registration.id, snapshot, issuedAt, printCount: 0 };
    demoReceipts.push(issued);
    return issued;
  }

  const db = await getDb();
  await db.execute(ISSUE_SQL, [id, registration.id, JSON.stringify(snapshot), issuedAt]);
  const stored = await getReceiptById(id);
  if (!stored) {
    throw new Error("Le reçu n'a pas pu être enregistré. Aucun numéro n'a été consommé.");
  }
  return stored;
};

/**
 * Compte une impression et la journalise : `printed` la première fois, `reprinted` ensuite.
 * Rend un NOUVEAU reçu, l'appelant garde l'ancien intact.
 */
export const markPrinted = async (receipt: Receipt): Promise<Receipt> => {
  const updated: Receipt = { ...receipt, printCount: receipt.printCount + 1 };

  if (DEMO_MODE) {
    const i = demoReceipts.findIndex((r) => r.id === receipt.id);
    if (i !== -1) demoReceipts[i] = updated;
  } else {
    const db = await getDb();
    await db.execute('UPDATE receipts SET print_count = print_count + 1 WHERE id = $1', [receipt.id]);
  }

  const isDuplicate = updated.printCount > 1;
  await logEvent(isDuplicate ? 'reprinted' : 'printed', 'receipt', receipt.id, summaryFor(updated), {
    number: updated.number,
    copy: updated.printCount,
  });
  return updated;
};

/** Un reçu déjà imprimé une fois : toute impression suivante porte la mention DUPLICATA. */
export const isDuplicateCopy = (receipt: Receipt): boolean => receipt.printCount > 0;
