import { getDb } from './db';
import { logEvent } from './audit';
import { DEMO_MODE, demoTemplate } from './demo';
import {
  isLogoDataUrl,
  isReceiptWidth,
  normalizeTemplateLines,
  parseTemplateRow,
  ParsedTemplate,
  ReceiptTemplate,
  templateLinesToText,
} from './receiptTemplate';

/**
 * Lecture et écriture du gabarit de reçu (table `receipt_template`, une seule ligne).
 *
 * La validation est faite DEUX fois, et ce n'est pas une redondance inutile : ici pour refuser
 * tôt avec un message que l'opérateur comprend, et dans le schéma (migration 14) comme dernier
 * rempart — une base trafiquée à la main ne doit pas pouvoir imprimer n'importe quoi.
 */

const COLUMNS =
  'width_mm, header_lines, footer_lines, logo_data_url, show_qr, show_phone, show_address, show_payment';

const UPSERT_SQL = `INSERT INTO receipt_template
  (id, width_mm, header_lines, footer_lines, logo_data_url, show_qr, show_phone, show_address, show_payment, updated_at)
  VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9)
  ON CONFLICT(id) DO UPDATE SET
    width_mm = excluded.width_mm,
    header_lines = excluded.header_lines,
    footer_lines = excluded.footer_lines,
    logo_data_url = excluded.logo_data_url,
    show_qr = excluded.show_qr,
    show_phone = excluded.show_phone,
    show_address = excluded.show_address,
    show_payment = excluded.show_payment,
    updated_at = excluded.updated_at`;

/**
 * Ramène un gabarit saisi à ce qui tient sur le papier, ou refuse.
 *
 * Les lignes sont normalisées (élaguées, bornées) : une saisie trop longue se coupe, ce n'est
 * pas une erreur à remonter. La largeur et le logo, eux, ne se rattrapent pas — ils sont refusés
 * avec un message, parce qu'accepter en silence un logo écarté serait mentir à l'opérateur.
 */
const sanitize = (template: ReceiptTemplate): ReceiptTemplate => {
  if (!isReceiptWidth(template.widthMm)) {
    throw new Error(`Largeur de papier non prise en charge : ${String(template.widthMm)} mm.`);
  }
  if (template.logoDataUrl !== null && !isLogoDataUrl(template.logoDataUrl)) {
    throw new Error('Logo refusé : seuls un PNG ou un JPEG de moins de 256 ko sont acceptés.');
  }
  return {
    ...template,
    headerLines: normalizeTemplateLines(templateLinesToText(template.headerLines)),
    footerLines: normalizeTemplateLines(templateLinesToText(template.footerLines)),
  };
};

export const loadReceiptTemplate = async (): Promise<ParsedTemplate> => {
  if (DEMO_MODE) return { template: demoTemplate.current, problems: [] };
  const db = await getDb();
  const found = await db.select<Record<string, unknown>[]>(
    `SELECT ${COLUMNS} FROM receipt_template WHERE id = 1`
  );
  return parseTemplateRow(found[0]);
};

/**
 * Enregistre le gabarit et rend la version réellement écrite (lignes normalisées).
 *
 * L'écriture est journalisée : changer l'en-tête d'une pièce comptable doit laisser une trace,
 * au même titre que corriger un montant. Le détail porte des compteurs et des drapeaux, pas le
 * logo lui-même — un journal n'a pas à grossir de 256 ko à chaque réglage.
 */
export const saveReceiptTemplate = async (template: ReceiptTemplate): Promise<ReceiptTemplate> => {
  const clean = sanitize(template);
  if (DEMO_MODE) {
    demoTemplate.current = clean;
  } else {
    const db = await getDb();
    await db.execute(UPSERT_SQL, [
      clean.widthMm,
      JSON.stringify(clean.headerLines),
      JSON.stringify(clean.footerLines),
      clean.logoDataUrl,
      clean.showQr ? 1 : 0,
      clean.showPhone ? 1 : 0,
      clean.showAddress ? 1 : 0,
      clean.showPayment ? 1 : 0,
      Date.now(),
    ]);
  }
  await logEvent('updated', 'receipt', 'template', 'Gabarit du reçu modifié', {
    widthMm: clean.widthMm,
    headerLines: clean.headerLines.length,
    footerLines: clean.footerLines.length,
    hasLogo: clean.logoDataUrl !== null,
    showQr: clean.showQr,
  });
  return clean;
};
