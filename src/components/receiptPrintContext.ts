import { createContext, useContext } from 'react';
import { Registration } from '../types';
import type { Receipt } from '../utils/receipts';

export interface ReceiptPrintContextValue {
  /**
   * Émet le reçu de l'inscription (ou retrouve le sien), l'imprime et journalise l'impression.
   * Rend le reçu imprimé, pour que l'appelant puisse le nommer par son numéro.
   * La promesse rejette avec un message en français si quoi que ce soit échoue.
   */
  printFor: (registration: Registration, activityName: string) => Promise<Receipt>;
  /** Vrai pendant l'émission et l'impression : de quoi désarmer le bouton. */
  isPrinting: boolean;
}

export const ReceiptPrintContext = createContext<ReceiptPrintContextValue | null>(null);

export const useReceiptPrint = (): ReceiptPrintContextValue => {
  const value = useContext(ReceiptPrintContext);
  if (!value) {
    throw new Error('useReceiptPrint doit être appelé dans <ReceiptPrintProvider>.');
  }
  return value;
};
