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

/**
 * Attend que l'image soit décodée, avant de rendre la main.
 *
 * Une image en URL de données se décode de façon ASYNCHRONE, même sans réseau, alors que
 * `window.print()` est un appel synchrone du système : sans cette attente, l'imprimante sort un
 * rectangle vide à la place du logo. Même piège que le QR, résolu là par un SVG en ligne.
 *
 * L'échec rejette plutôt que de laisser passer un blanc : rien n'est perdu, le reçu garde son
 * numéro et son compteur d'impressions à zéro, donc la prochaine tentative reste un original.
 */
export const preloadPrintImage = async (dataUrl: string): Promise<void> => {
  const image = new Image();
  image.src = dataUrl;
  try {
    await image.decode();
  } catch {
    throw new Error('Logo illisible : impression interrompue. Remplacez-le dans les réglages du reçu.');
  }
};
