import { ReactNode, useCallback, useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import QRCode from 'qrcode';
import { Registration } from '../types';
import { isDuplicateCopy, issueReceipt, markPrinted, Receipt } from '../utils/receipts';
import { receiptQrPayload, ReceiptTemplate } from '../utils/receiptTemplate';
import { preloadPrintImage, printReceipt } from '../utils/printReceipt';
import { PREVIEW_RECEIPT } from './receiptPreviewSample';
import { ReceiptPrintContext, ReceiptPrintContextValue } from './receiptPrintContext';
import ReceiptTemplateProvider from './ReceiptTemplateProvider';
import { useReceiptTemplate } from './receiptTemplateContext';
import ReceiptTicket from './ReceiptTicket';

interface Pending {
  receipt: Receipt;
  qrSvg?: string;
  isDuplicate: boolean;
  /** Feuille d'essai : rien n'a été émis ni compté, et le papier doit le dire. */
  isSpecimen?: boolean;
}

/** Marge nulle : la place est comptée en millimètres, le QR n'a pas de blanc à perdre. */
const QR_OPTIONS = { type: 'svg', margin: 0, errorCorrectionLevel: 'M' } as const;

/**
 * Orchestre l'impression d'un reçu, et héberge le ticket hors de l'arbre de l'application.
 *
 * Le ticket est monté en portail sur `document.body` : `#receipt-print-root` est le seul
 * élément visible en `@media print`, et il doit rester hors de `#root` pour qu'aucun
 * ancêtre en `overflow` ou en `container-type` ne puisse le rogner.
 *
 * Le rendu est poussé en `flushSync` avant `window.print()`, qui est un appel synchrone du
 * système : sans cela React pourrait n'avoir pas encore écrit le ticket dans le DOM, et
 * l'imprimante sortirait une page blanche. C'est l'usage prévu de cette échappatoire.
 *
 * Tout ce qui se décode de façon asynchrone est préparé AVANT ce `flushSync` : le QR en SVG en
 * ligne, le logo par `preloadPrintImage`. Une image encore en cours de décodage sortirait en
 * rectangle vide.
 */
function PrintOrchestrator({ children }: { children: ReactNode }) {
  const { template } = useReceiptTemplate();
  const [pending, setPending] = useState<Pending | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  const printFor = useCallback(
    async (registration: Registration, activityName: string): Promise<Receipt> => {
      setIsPrinting(true);
      try {
        const receipt = await issueReceipt(registration, activityName);
        const isDuplicate = isDuplicateCopy(receipt);
        const qrSvg = template.showQr
          ? await QRCode.toString(receiptQrPayload(receipt), QR_OPTIONS)
          : undefined;
        if (template.logoDataUrl) await preloadPrintImage(template.logoDataUrl);

        flushSync(() => setPending({ receipt, qrSvg, isDuplicate }));
        /*
         * Le ticket RESTE monté après l'ordre d'impression, et n'est remplacé qu'au tirage
         * suivant. Ce n'est pas une négligence : sur macOS, wry appelle
         * `setCanSpawnSeparateThread(true)` puis `runOperationModalForWindow…`
         * (wry 0.57.1, `src/wkwebview/mod.rs`), donc l'invoke rend la main AVANT que
         * l'opérateur ait validé le dialogue. Démonter ici vidait le document pendant que le
         * dialogue était encore ouvert : page blanche, observée sur un Mac réel. Sur Windows
         * `window.print()` est bloquant, ce qui rendait le défaut invisible.
         *
         * Le ticket laissé en place est en `display: none` hors impression : il ne coûte qu'un
         * nœud caché, et aucun minuteur n'a à devenir l'arbitre de l'impression.
         */
        // Attendu : sur macOS c'est un invoke, et son refus doit remonter à l'opérateur.
        await printReceipt(template.widthMm);
        /*
         * On compte la tentative, pas la feuille sortie : le dialogue système ne dit pas si
         * l'utilisateur a annulé. Pour une pièce comptable, mieux vaut marquer un DUPLICATA
         * de trop que de remettre deux originaux du même paiement.
         */
        return await markPrinted(receipt);
      } finally {
        setIsPrinting(false);
      }
    },
    [template]
  );

  /**
   * Essai de calage. Même chemin d'impression que le vrai reçu — même composant, même largeur,
   * même préchargement du logo — mais AUCUNE écriture : pas de numéro consommé, pas de compteur
   * incrémenté, pas de ligne d'historique. C'est la réponse à « parfois j'imprime juste pour
   * tester » : un essai ne doit pas transformer le prochain tirage réel en duplicata.
   */
  const printSample = useCallback(async (): Promise<void> => {
    setIsPrinting(true);
    try {
      const qrSvg = template.showQr
        ? await QRCode.toString(receiptQrPayload(PREVIEW_RECEIPT), QR_OPTIONS)
        : undefined;
      if (template.logoDataUrl) await preloadPrintImage(template.logoDataUrl);

      flushSync(() => setPending({ receipt: PREVIEW_RECEIPT, qrSvg, isDuplicate: false, isSpecimen: true }));
      await printReceipt(template.widthMm);
    } finally {
      setIsPrinting(false);
    }
  }, [template]);

  const value = useMemo<ReceiptPrintContextValue>(
    () => ({ printFor, printSample, isPrinting }),
    [printFor, printSample, isPrinting]
  );

  return (
    <ReceiptPrintContext.Provider value={value}>
      {children}
      {pending && createPortal(<PrintRoot pending={pending} template={template} />, document.body)}
    </ReceiptPrintContext.Provider>
  );
}

const PrintRoot = ({ pending, template }: { pending: Pending; template: ReceiptTemplate }) => (
  <div id="receipt-print-root">
    <ReceiptTicket
      receipt={pending.receipt}
      template={template}
      qrSvg={pending.qrSvg}
      isDuplicate={pending.isDuplicate}
      isSpecimen={pending.isSpecimen}
    />
  </div>
);

/**
 * Point d'entrée unique : le gabarit enveloppe l'orchestrateur, qui en a besoin. Les deux
 * responsabilités restent dans deux fichiers, mais l'application n'a qu'un fournisseur à poser.
 */
export default function ReceiptPrintProvider({ children }: { children: ReactNode }) {
  return (
    <ReceiptTemplateProvider>
      <PrintOrchestrator>{children}</PrintOrchestrator>
    </ReceiptTemplateProvider>
  );
}
