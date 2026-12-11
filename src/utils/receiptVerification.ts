import { Registration } from '../types';
import { ReceiptSnapshot } from './receipts';

/**
 * Vérifier un reçu, pas contrôler une entrée (lot 3).
 *
 * Le QR du ticket porte `ACTIO:<numéro>:<identifiant>` et aucune URL : l'application est locale.
 * Vérifier consiste donc à retrouver la pièce par son numéro, puis à montrer l'instantané GELÉ
 * tel qu'il a été imprimé, et à dire ce que l'inscription d'aujourd'hui en dit de différent.
 *
 * Ce module reste pur : ni base, ni DOM, ni mise en forme. Les lectures vivent dans
 * `receiptVerifyStore.ts`, l'affichage dans `pages/ReceiptVerify.tsx`.
 */

/** Ce que l'opérateur cherche : un numéro, et l'identifiant si la saisie vient du QR. */
export interface ReceiptQuery {
  number: number;
  /** `null` quand le numéro a été tapé à la main : il n'y a alors rien à recouper. */
  id: string | null;
}

/** 9 999 999 reçus : au-delà, la saisie est une erreur, pas une pièce comptable. */
export const MAX_RECEIPT_NUMBER_DIGITS = 7;
/** Un identifiant est un UUID (36 caractères) ; la marge couvre un format futur. */
const MAX_RECEIPT_ID_CHARS = 64;

const QR_PREFIX = 'actio:';
/** `n°`, `N°`, `no`, `#` : ce que l'opérateur écrit naturellement devant un numéro de pièce. */
const NUMBER_ORNAMENTS = /^(?:n[°o]|#)\s*/i;

const parsePositiveNumber = (raw: string): number | null => {
  if (!/^\d+$/.test(raw) || raw.length > MAX_RECEIPT_NUMBER_DIGITS) return null;
  const value = Number(raw);
  return value >= 1 ? value : null;
};

const parseId = (raw: string): string | null => {
  if (raw.length === 0 || raw.length > MAX_RECEIPT_ID_CHARS) return null;
  return /^[\w-]+$/.test(raw) ? raw : null;
};

/**
 * Lit la saisie de l'opérateur : un numéro tapé, ou le contenu du QR collé par une douchette.
 *
 * Rend `null` plutôt que de deviner. Un QR tronqué (`ACTIO:12`) ou enrobé dans autre chose
 * (`https://…/ACTIO:12:abc`) est refusé : sur une pièce comptable, une demi-lecture vaut moins
 * qu'un refus net, qui invite à taper le numéro imprimé en clair juste sous le QR.
 */
export const parseReceiptQuery = (raw: string): ReceiptQuery | null => {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  if (trimmed.toLowerCase().startsWith(QR_PREFIX)) {
    const parts = trimmed.split(':');
    if (parts.length !== 3) return null;
    const number = parsePositiveNumber(parts[1]);
    const id = parseId(parts[2]);
    return number !== null && id !== null ? { number, id } : null;
  }

  const number = parsePositiveNumber(trimmed.replace(NUMBER_ORNAMENTS, ''));
  return number !== null ? { number, id: null } : null;
};

/** Les champs de l'instantané qu'on peut confronter à l'inscription, dans l'ordre du ticket. */
export const COMPARABLE_FIELDS = [
  'lastName',
  'firstName',
  'phone',
  'address',
  'registrationDate',
  'activityName',
  'paymentType',
  'amount',
] as const;
export type ComparableField = (typeof COMPARABLE_FIELDS)[number];

/**
 * Ce que l'inscription d'aujourd'hui dit de différent du papier remis.
 *
 * Ce n'est PAS un verdict de fraude : corriger un montant mal saisi est légitime, et le reçu
 * gelé est précisément là pour que la correction se voie. L'écran le dit dans ces termes.
 *
 * `registration` à `null` = reçu détaché (inscription supprimée) : il n'y a plus rien à
 * comparer, et l'absence n'est pas une différence. L'appelant le signale séparément.
 */
export const diffSnapshot = (
  snapshot: ReceiptSnapshot,
  registration: Registration | null,
  activityName: string
): readonly ComparableField[] => {
  if (registration === null) return [];
  const today: Record<ComparableField, string | number> = {
    lastName: registration.lastName,
    firstName: registration.firstName,
    phone: registration.phone,
    address: registration.address,
    registrationDate: registration.registrationDate,
    activityName,
    paymentType: registration.paymentType,
    amount: registration.amount,
  };
  return COMPARABLE_FIELDS.filter((field) => snapshot[field] !== today[field]);
};
