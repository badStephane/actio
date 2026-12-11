import { Receipt } from './receipts';

/**
 * Gabarit du reçu imprimé : la part réglable du papier.
 *
 * Le gabarit vit EN BASE et non en localStorage : un thème perdu est sans gravité, un en-tête
 * d'organisation non — et une restauration de sauvegarde est précisément le moment où il faut le
 * retrouver. La sauvegarde étant un `VACUUM INTO` du fichier entier, le logo voyage avec elle.
 *
 * Ce module reste pur (aucun accès à la base, aucun DOM) : il est importé par le ticket, par
 * l'écran de réglages et par les tests de modèle. Les lectures et écritures vivent dans
 * `receiptTemplateStore.ts`.
 */
export interface ReceiptTemplate {
  /** Largeur du PAPIER. La zone imprimable est plus étroite (48 mm sur 58, 72 sur 80). */
  widthMm: ReceiptWidthMm;
  headerLines: readonly string[];
  footerLines: readonly string[];
  /** PNG ou JPEG en base64, ou `null`. Jamais une URL : l'application est hors ligne. */
  logoDataUrl: string | null;
  showQr: boolean;
  showPhone: boolean;
  showAddress: boolean;
  showPayment: boolean;
}

export const RECEIPT_WIDTHS_MM = [58, 80] as const;
export type ReceiptWidthMm = (typeof RECEIPT_WIDTHS_MM)[number];

export const MAX_TEMPLATE_LINES = 4;
/** 48 mm imprimables à 11 pt gras : au-delà, la ligne passe à la ligne et casse le centrage. */
export const MAX_TEMPLATE_LINE_CHARS = 32;
/**
 * Plafond du logo, en caractères de l'URL de données. Il DOIT rester égal à la contrainte
 * `length(logo_data_url) <= 262144` de la migration 14 : le schéma est le dernier rempart,
 * celui-ci n'est là que pour refuser tôt et avec un message lisible.
 */
export const MAX_LOGO_DATA_URL_CHARS = 262_144;
/** Pas de SVG : du script peut y vivre, et une imprimante thermique ne le rendrait pas mieux. */
const LOGO_PREFIXES = ['data:image/png;base64,', 'data:image/jpeg;base64,'] as const;

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplate = Object.freeze({
  widthMm: 58,
  headerLines: Object.freeze(['REÇU DE PAIEMENT']),
  footerLines: Object.freeze(['Merci de conserver ce reçu.']),
  logoDataUrl: null,
  showQr: true,
  showPhone: true,
  showAddress: true,
  showPayment: true,
});

export const isReceiptWidth = (value: unknown): value is ReceiptWidthMm =>
  RECEIPT_WIDTHS_MM.includes(value as ReceiptWidthMm);

export const isLogoDataUrl = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= MAX_LOGO_DATA_URL_CHARS &&
  LOGO_PREFIXES.some((prefix) => value.startsWith(prefix));

/** Saisie libre de l'opérateur -> lignes bornées. Appliqué à la saisie ET à la relecture. */
export const normalizeTemplateLines = (raw: string): string[] =>
  raw
    .split('\n')
    .map((line) => line.trim().slice(0, MAX_TEMPLATE_LINE_CHARS))
    .filter((line) => line.length > 0)
    .slice(0, MAX_TEMPLATE_LINES);

export const templateLinesToText = (lines: readonly string[]): string => lines.join('\n');

/**
 * Contenu du QR. Pas d'URL : l'application est 100 % locale, un lien ne mènerait nulle part.
 * Le numéro permet la lecture à l'œil, l'identifiant permet de retrouver la ligne en base.
 */
export const receiptQrPayload = (receipt: Receipt): string => `ACTIO:${receipt.number}:${receipt.id}`;

export interface ParsedTemplate {
  template: ReceiptTemplate;
  /** Un message par champ illisible, à afficher dans les réglages. Vide = ligne saine. */
  problems: readonly string[];
}

/** `null` = illisible (l'appelant signalera) ; `[]` = vide par choix, ce qui est légitime. */
const parseLines = (raw: unknown): string[] | null => {
  if (typeof raw !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.some((line) => typeof line !== 'string')) return null;
  return normalizeTemplateLines((parsed as string[]).join('\n'));
};

/**
 * Lit la ligne unique de `receipt_template`.
 *
 * Chaque champ est validé séparément et retombe sur son défaut en se signalant : un gabarit
 * abîmé ne doit pas empêcher d'imprimer un reçu, mais il ne doit pas non plus passer en silence.
 * Absence de ligne = gabarit par défaut, sans rien signaler (base neuve, ou mode démo).
 */
export const parseTemplateRow = (row: unknown): ParsedTemplate => {
  if (typeof row !== 'object' || row === null) {
    return { template: DEFAULT_RECEIPT_TEMPLATE, problems: [] };
  }
  const o = row as Record<string, unknown>;
  const problems: string[] = [];

  const widthMm = isReceiptWidth(o.width_mm) ? o.width_mm : DEFAULT_RECEIPT_TEMPLATE.widthMm;
  if (widthMm !== o.width_mm) {
    problems.push(`Largeur de papier inconnue (${String(o.width_mm)}) : ${widthMm} mm appliqué.`);
  }

  const headerLines = parseLines(o.header_lines);
  if (headerLines === null) problems.push("Lignes d'en-tête illisibles : en-tête par défaut appliqué.");

  const footerLines = parseLines(o.footer_lines);
  if (footerLines === null) problems.push('Lignes de pied de page illisibles : pied par défaut appliqué.');

  let logoDataUrl: string | null = null;
  if (o.logo_data_url !== null && o.logo_data_url !== undefined) {
    if (isLogoDataUrl(o.logo_data_url)) logoDataUrl = o.logo_data_url;
    else problems.push('Logo écarté : seuls un PNG ou un JPEG, sous 256 ko, sont acceptés.');
  }

  const readFlag = (column: string, label: string, fallback: boolean): boolean => {
    const value = o[column];
    if (value === 0 || value === 1) return value === 1;
    problems.push(`Réglage « ${label} » illisible (${String(value)}) : valeur par défaut appliquée.`);
    return fallback;
  };

  return {
    template: {
      widthMm,
      headerLines: headerLines ?? [...DEFAULT_RECEIPT_TEMPLATE.headerLines],
      footerLines: footerLines ?? [...DEFAULT_RECEIPT_TEMPLATE.footerLines],
      logoDataUrl,
      showQr: readFlag('show_qr', 'QR code', DEFAULT_RECEIPT_TEMPLATE.showQr),
      showPhone: readFlag('show_phone', 'téléphone', DEFAULT_RECEIPT_TEMPLATE.showPhone),
      showAddress: readFlag('show_address', 'adresse', DEFAULT_RECEIPT_TEMPLATE.showAddress),
      showPayment: readFlag('show_payment', 'mode de paiement', DEFAULT_RECEIPT_TEMPLATE.showPayment),
    },
    problems,
  };
};
