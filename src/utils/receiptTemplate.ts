import { Receipt } from './receipts';

/**
 * Gabarit du reçu imprimé.
 *
 * Le lot 1 livre les valeurs par défaut en constante ; le lot 2 branchera la même forme sur une
 * table pour que l'opérateur la règle depuis l'application. Le gabarit vivra en base et NON en
 * localStorage : un thème perdu est sans gravité, un en-tête d'organisation non — et une
 * restauration de sauvegarde est précisément le moment où il faut le retrouver.
 */
export interface ReceiptTemplate {
  /** Largeur du PAPIER. La zone imprimable est plus étroite (48 mm sur 58, 72 sur 80). */
  widthMm: ReceiptWidthMm;
  headerLines: readonly string[];
  footerLines: readonly string[];
  showQr: boolean;
}

export const RECEIPT_WIDTHS_MM = [58, 80] as const;
export type ReceiptWidthMm = (typeof RECEIPT_WIDTHS_MM)[number];

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplate = Object.freeze({
  widthMm: 58,
  headerLines: Object.freeze(['REÇU DE PAIEMENT']),
  footerLines: Object.freeze(['Merci de conserver ce reçu.']),
  showQr: true,
});

export const isReceiptWidth = (value: unknown): value is ReceiptWidthMm =>
  RECEIPT_WIDTHS_MM.includes(value as ReceiptWidthMm);

/**
 * Contenu du QR. Pas d'URL : l'application est 100 % locale, un lien ne mènerait nulle part.
 * Le numéro permet la lecture à l'œil, l'identifiant permet de retrouver la ligne en base.
 */
export const receiptQrPayload = (receipt: Receipt): string => `ACTIO:${receipt.number}:${receipt.id}`;
