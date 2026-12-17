import { Activity } from '../types';
import { Closure, ClosureLine, ClosureStock } from './closure';
import { CashPost, isPostCode } from './cashPost';
import { PaymentType } from './sales';

/**
 * La fiche de clôture d'un poste, telle qu'elle circule EN FICHIER (D55).
 *
 * Elle ne porte que des AGRÉGATS — jamais les ventes (D57) : un poste ne reçoit pas les
 * encaissements d'un autre, il en reçoit le résumé. Cela borne ce qui voyage sur une clé USB, et
 * garantit qu'aucune numérotation étrangère ne vient polluer la base du poste consolidateur.
 *
 * La lecture refuse tout ce qui n'est pas exactement ce qu'Actio a écrit, totaux recalculés
 * compris : une consolidation fausse est pire que pas de consolidation du tout, parce qu'elle
 * donne un chiffre à qui compte l'argent.
 */

export const CLOSURE_SHEET_FORMAT = 'actio.cloture';
const CLOSURE_SHEET_VERSION = 1;

export interface ClosureSheet {
  format: typeof CLOSURE_SHEET_FORMAT;
  version: number;
  postCode: string;
  postLabel: string;
  activityId: string;
  activityName: string;
  activityDate?: string;
  closedAt: number;
  lines: readonly ClosureLine[];
  stock: readonly ClosureStock[];
  ticketCount: number;
  total: number;
  byPayment: Record<PaymentType, number>;
  cashToRemit: number;
  saleCount: number;
  voidedCount: number;
  voidedTotal: number;
}

const NOT_A_SHEET = "Ce fichier n'est pas une fiche de clôture Actio.";
const TOO_NEW = "Cette fiche vient d'une version plus récente d'Actio. Mettez ce poste à jour avant de l'importer.";
const BAD_TOTALS = 'Fiche refusée : ses totaux ne correspondent pas à son détail.';

/** Nom de fichier proposé : lisible, triable, et sans rien à deviner. */
export const sheetFileName = (postCode: string, activityDate?: string): string =>
  activityDate ? `cloture_${postCode}_${activityDate}` : `cloture_${postCode}`;

export const buildClosureSheet = (
  closure: Closure,
  activity: Activity,
  post: CashPost,
  closedAt: number
): ClosureSheet => ({
  format: CLOSURE_SHEET_FORMAT,
  version: CLOSURE_SHEET_VERSION,
  postCode: post.code,
  postLabel: post.label,
  activityId: activity.id,
  activityName: activity.name,
  ...(activity.eventDate ? { activityDate: activity.eventDate } : {}),
  closedAt,
  lines: closure.lines,
  stock: closure.stock,
  ticketCount: closure.ticketCount,
  total: closure.total,
  byPayment: closure.byPayment,
  cashToRemit: closure.cashToRemit,
  saleCount: closure.saleCount,
  voidedCount: closure.voidedCount,
  voidedTotal: closure.voidedTotal,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Entier positif ou nul : les francs CFA n'ont pas de centimes (D1), et rien ne se compte en négatif. */
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const requireCounts = (sheet: Record<string, unknown>, keys: readonly string[]): void => {
  for (const key of keys) {
    if (!isCount(sheet[key])) {
      throw new Error(`Fiche refusée : montant ou quantité illisible (${key}).`);
    }
  }
};

const readLines = (raw: unknown): ClosureLine[] => {
  if (!Array.isArray(raw)) throw new Error(NOT_A_SHEET);
  return raw.map((line) => {
    if (!isRecord(line)) throw new Error(NOT_A_SHEET);
    const { ticketTypeId, label, unitPrice, quantity, revenue } = line;
    if (typeof ticketTypeId !== 'string' || ticketTypeId.length === 0) throw new Error(NOT_A_SHEET);
    if (typeof label !== 'string' || label.trim().length === 0) {
      throw new Error('Fiche refusée : une catégorie sans libellé.');
    }
    if (!isCount(unitPrice) || !isCount(quantity) || !isCount(revenue)) {
      throw new Error('Fiche refusée : montant ou quantité illisible dans une catégorie.');
    }
    // Une ligne doit se recalculer : quantité × prix = chiffre de la ligne.
    if (quantity * unitPrice !== revenue) throw new Error(BAD_TOTALS);
    return { ticketTypeId, label, unitPrice, quantity, revenue };
  });
};

const readStock = (raw: unknown): ClosureStock[] => {
  if (!Array.isArray(raw)) throw new Error(NOT_A_SHEET);
  return raw.map((entry) => {
    if (!isRecord(entry)) throw new Error(NOT_A_SHEET);
    const { ticketTypeId, label, receivedQty, sold } = entry;
    if (typeof ticketTypeId !== 'string' || ticketTypeId.length === 0) throw new Error(NOT_A_SHEET);
    if (typeof label !== 'string' || label.trim().length === 0) {
      throw new Error('Fiche refusée : une souche sans libellé.');
    }
    if (!isCount(receivedQty) || !isCount(sold)) {
      throw new Error('Fiche refusée : montant ou quantité illisible dans les souches.');
    }
    // `remaining` est recalculé, jamais cru sur parole : c'est une soustraction, pas une donnée.
    return { ticketTypeId, label, receivedQty, sold, remaining: receivedQty - sold };
  });
};

const readPayments = (raw: unknown): Record<PaymentType, number> => {
  if (!isRecord(raw)) throw new Error(NOT_A_SHEET);
  const { cash, wave, orange_money: orangeMoney } = raw;
  if (!isCount(cash) || !isCount(wave) || !isCount(orangeMoney)) {
    throw new Error('Fiche refusée : montant illisible par mode de paiement.');
  }
  return { cash, wave, orange_money: orangeMoney };
};

/**
 * Lit une fiche reçue d'un autre poste.
 *
 * Lève une Error au message français au premier doute. Les totaux sont RECALCULÉS et confrontés :
 * somme des lignes = total, somme des modes de paiement = total, espèces à remettre = mode
 * « espèces ». Une fiche retouchée à la main dans un éditeur de texte se voit là.
 */
export const parseClosureSheet = (raw: string): ClosureSheet => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(NOT_A_SHEET);
  }
  if (!isRecord(parsed)) throw new Error(NOT_A_SHEET);
  if (parsed.format !== CLOSURE_SHEET_FORMAT) throw new Error(NOT_A_SHEET);
  if (!isCount(parsed.version) || parsed.version < 1) throw new Error(NOT_A_SHEET);
  if (parsed.version > CLOSURE_SHEET_VERSION) throw new Error(TOO_NEW);

  if (typeof parsed.postCode !== 'string' || !isPostCode(parsed.postCode)) {
    throw new Error('Fiche refusée : code du poste illisible.');
  }
  if (typeof parsed.activityId !== 'string' || parsed.activityId.length === 0) {
    throw new Error('Fiche refusée : soirée illisible.');
  }
  if (typeof parsed.activityName !== 'string' || parsed.activityName.trim().length === 0) {
    throw new Error('Fiche refusée : soirée sans nom.');
  }
  if (parsed.activityDate !== undefined && typeof parsed.activityDate !== 'string') {
    throw new Error('Fiche refusée : soirée illisible.');
  }
  if (typeof parsed.postLabel !== 'string') throw new Error('Fiche refusée : code du poste illisible.');

  requireCounts(parsed, ['closedAt', 'ticketCount', 'total', 'cashToRemit', 'saleCount', 'voidedCount', 'voidedTotal']);

  const lines = readLines(parsed.lines);
  const stock = readStock(parsed.stock);
  const byPayment = readPayments(parsed.byPayment);
  const total = parsed.total as number;

  const linesTotal = lines.reduce((sum, line) => sum + line.revenue, 0);
  const linesTickets = lines.reduce((sum, line) => sum + line.quantity, 0);
  const paymentsTotal = byPayment.cash + byPayment.wave + byPayment.orange_money;
  if (linesTotal !== total || paymentsTotal !== total) throw new Error(BAD_TOTALS);
  if (linesTickets !== parsed.ticketCount) throw new Error(BAD_TOTALS);
  if (byPayment.cash !== parsed.cashToRemit) throw new Error(BAD_TOTALS);

  return {
    format: CLOSURE_SHEET_FORMAT,
    version: parsed.version,
    postCode: parsed.postCode,
    postLabel: parsed.postLabel,
    activityId: parsed.activityId,
    activityName: parsed.activityName,
    ...(parsed.activityDate !== undefined ? { activityDate: parsed.activityDate } : {}),
    closedAt: parsed.closedAt as number,
    lines,
    stock,
    ticketCount: parsed.ticketCount as number,
    total,
    byPayment,
    cashToRemit: parsed.cashToRemit as number,
    saleCount: parsed.saleCount as number,
    voidedCount: parsed.voidedCount as number,
    voidedTotal: parsed.voidedTotal as number,
  };
};
