/**
 * Lire ce qu'on présente au guichet d'une soirée : le QR d'un ticket, ou son numéro tapé.
 *
 * Le QR porte `ACTIO:V:<poste>-<numéro>:<identifiant>` (D58) et aucune URL : l'application est
 * locale. Le `V` distingue un ticket de vente du reçu d'inscription, dont le QR est
 * `ACTIO:<numéro>:<identifiant>` — deux papiers, deux lecteurs, aucune confusion possible.
 *
 * Module pur : ni base, ni DOM. Les lectures vivent dans `saleVerifyStore.ts`.
 */

/** Ce qu'on cherche : un poste, un numéro, et l'identifiant si la saisie vient du QR. */
export interface SaleQuery {
  postCode: string;
  number: number;
  /** `null` quand le numéro a été tapé à la main : il n'y a alors rien à recouper. */
  id: string | null;
}

/** 9 999 999 ventes sur un poste : au-delà, la saisie est une erreur. */
const MAX_SALE_NUMBER_DIGITS = 7;
/** Un identifiant est un UUID (36 caractères) ; la marge couvre un format futur. */
const MAX_SALE_ID_CHARS = 64;

const QR_PREFIX = 'actio:v:';
/** `n°`, `N°`, `no`, `#` : ce que l'opérateur écrit naturellement devant un numéro. */
const NUMBER_ORNAMENTS = /^(?:n[°o]|#)\s*/i;
/*
 * `<poste>-<numéro>` : le poste est en majuscules, chiffres et tirets (même alphabet que la
 * colonne `cash_post.code`), le numéro est le dernier groupe de chiffres. Le découpage se fait
 * sur le DERNIER tiret, parce qu'un code de poste peut lui-même en contenir (ENTREE-2).
 */
const SALE_NUMBER_PATTERN = /^([A-Z0-9-]{1,8})-(\d{1,8})$/;

const parseNumberedCode = (raw: string): { postCode: string; number: number } | null => {
  const match = SALE_NUMBER_PATTERN.exec(raw.toUpperCase());
  if (!match) return null;
  const [, postCode, digits] = match;
  if (digits.length > MAX_SALE_NUMBER_DIGITS) return null;
  const number = Number(digits);
  if (number < 1) return null;
  // Un code de poste ne se termine pas par un tiret : « E1- » n'est pas un poste.
  return postCode.endsWith('-') ? null : { postCode, number };
};

const parseId = (raw: string): string | null => {
  if (raw.length === 0 || raw.length > MAX_SALE_ID_CHARS) return null;
  return /^[\w-]+$/.test(raw) ? raw : null;
};

/**
 * Lit la saisie : le contenu du QR collé par une douchette, ou le numéro imprimé en clair.
 *
 * Rend `null` plutôt que de deviner — y compris pour un QR de reçu d'inscription, qui n'est pas
 * l'affaire de ce lecteur, et pour un numéro sans code de poste : sans poste, on ignore de quelle
 * caisse vient le ticket, et deux postes peuvent avoir émis le même numéro.
 */
export const parseSaleQuery = (raw: string): SaleQuery | null => {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  if (trimmed.toLowerCase().startsWith(QR_PREFIX)) {
    const parts = trimmed.split(':');
    if (parts.length !== 4) return null;
    const numbered = parseNumberedCode(parts[2]);
    const id = parseId(parts[3]);
    return numbered !== null && id !== null ? { ...numbered, id } : null;
  }

  const numbered = parseNumberedCode(trimmed.replace(NUMBER_ORNAMENTS, '').trim());
  return numbered !== null ? { ...numbered, id: null } : null;
};
