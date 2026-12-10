import { ReactNode, useCallback, useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import QRCode from 'qrcode';
import { Registration } from '../types';
import { isDuplicateCopy, issueReceipt, markPrinted, Receipt } from '../utils/receipts';
import { DEFAULT_RECEIPT_TEMPLATE, receiptQrPayload, ReceiptTemplate } from '../utils/receiptTemplate';
import { printReceipt } from '../utils/printReceipt';
import { ReceiptPrintContext, ReceiptPrintContextValue } from './receiptPrintContext';
import ReceiptTicket from './ReceiptTicket';

interface Pending {
  receipt: Receipt;
  qrSvg?: string;
  isDuplicate: boolean;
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
 */
export default function ReceiptPrintProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  // Lot 1 : le gabarit par défaut. Lot 2 : il viendra de la base, chargé ici.
  const template: ReceiptTemplate = DEFAULT_RECEIPT_TEMPLATE;

  const printFor = useCallback(
    async (registration: Registration, activityName: string): Promise<Receipt> => {
      setIsPrinting(true);
      try {
        const receipt = await issueReceipt(registration, activityName);
        const isDuplicate = isDuplicateCopy(receipt);
        const qrSvg = template.showQr
          ? await QRCode.toString(receiptQrPayload(receipt), QR_OPTIONS)
          : undefined;

        flushSync(() => setPending({ receipt, qrSvg, isDuplicate }));
        try {
          printReceipt(template.widthMm);
          /*
           * On compte la tentative, pas la feuille sortie : le dialogue système ne dit pas si
           * l'utilisateur a annulé. Pour une pièce comptable, mieux vaut marquer un DUPLICATA
           * de trop que de remettre deux originaux du même paiement.
           */
          return await markPrinted(receipt);
        } finally {
          setPending(null);
        }
      } finally {
        setIsPrinting(false);
      }
    },
    [template]
  );

  const value = useMemo<ReceiptPrintContextValue>(() => ({ printFor, isPrinting }), [printFor, isPrinting]);

  return (
    <ReceiptPrintContext.Provider value={value}>
      {children}
      {pending &&
        createPortal(
          <div id="receipt-print-root">
            <ReceiptTicket
              receipt={pending.receipt}
              template={template}
              qrSvg={pending.qrSvg}
              isDuplicate={pending.isDuplicate}
            />
          </div>,
          document.body
        )}
    </ReceiptPrintContext.Provider>
  );
}
