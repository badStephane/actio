import { isReceiptWidth, ReceiptWidthMm } from './receiptTemplate';

const PAGE_RULE_ID = 'receipt-page-rule';

/**
 * Pose la règle `@page` puis ouvre le dialogue d'impression du système.
 *
 * La règle est injectée et non écrite dans index.css parce qu'`@page` ne peut pas être
 * conditionnée par une classe : la largeur du papier est un réglage, pas une feuille de style.
 * `size: Xmm auto` laisse la hauteur libre — un reçu n'a pas de pagination.
 *
 * `window.print` n'est PAS la même chose selon la plateforme (vérifié dans tauri 2.12.5,
 * `src/webview/plugin.rs` : « window.print works on Linux/Windows; need to use the API on
 * macOS ») :
 * - Windows et Linux : la fonction native de la WebView, synchrone, qui ouvre l'aperçu ;
 * - macOS et iOS : Tauri la remplace par `invoke('plugin:webview|print')`, donc elle rend une
 *   PROMESSE, et elle exige la permission `core:webview:allow-print` — absente de
 *   `core:default`, d'où la capability `macos-print.json`.
 *
 * La promesse est donc rendue à l'appelant quand il y en a une : sans cela un refus de
 * permission partirait en rejet non capté et l'impression échouerait en silence sur Mac.
 * La validation, elle, lève de façon synchrone : rien n'est injecté ni imprimé.
 */
export const printReceipt = (widthMm: ReceiptWidthMm): Promise<void> => {
  if (!isReceiptWidth(widthMm)) {
    throw new Error(`Largeur de papier non prise en charge : ${String(widthMm)} mm.`);
  }
  const existing = document.getElementById(PAGE_RULE_ID);
  const style = existing instanceof HTMLStyleElement ? existing : document.createElement('style');
  style.id = PAGE_RULE_ID;
  style.textContent = `@page { size: ${widthMm}mm auto; margin: 0; }`;
  if (!existing) document.head.appendChild(style);
  const result: unknown = window.print();
  return result instanceof Promise ? (result as Promise<void>) : Promise.resolve();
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
