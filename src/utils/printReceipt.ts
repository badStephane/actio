import { isReceiptWidth, ReceiptWidthMm } from './receiptTemplate';

const PAGE_RULE_ID = 'receipt-page-rule';

/**
 * Pose la règle `@page` puis ouvre le dialogue d'impression du système.
 *
 * La règle est injectée et non écrite dans index.css parce qu'`@page` ne peut pas être
 * conditionnée par une classe : la largeur du papier est un réglage, pas une feuille de style.
 * `size: Xmm auto` laisse la hauteur libre — un reçu n'a pas de pagination.
 */
export const printReceipt = (widthMm: ReceiptWidthMm): void => {
  if (!isReceiptWidth(widthMm)) {
    throw new Error(`Largeur de papier non prise en charge : ${String(widthMm)} mm.`);
  }
  const existing = document.getElementById(PAGE_RULE_ID);
  const style = existing instanceof HTMLStyleElement ? existing : document.createElement('style');
  style.id = PAGE_RULE_ID;
  style.textContent = `@page { size: ${widthMm}mm auto; margin: 0; }`;
  if (!existing) document.head.appendChild(style);
  window.print();
};
