import { createContext, useContext } from 'react';
import { Registration } from '../types';
import type { Receipt } from '../utils/receipts';
import type { Sale } from '../utils/sales';

export interface ReceiptPrintContextValue {
  /**
   * Émet le reçu de l'inscription (ou retrouve le sien), l'imprime et journalise l'impression.
   * Rend le reçu imprimé, pour que l'appelant puisse le nommer par son numéro.
   * La promesse rejette avec un message en français si quoi que ce soit échoue.
   */
  printFor: (registration: Registration, activityName: string) => Promise<Receipt>;
  /**
   * Imprime une FEUILLE D'ESSAI au gabarit en cours : l'exemplaire fictif des réglages, marqué
   * « SPÉCIMEN · SANS VALEUR ». N'émet aucun reçu, ne consomme aucun numéro, ne compte aucune
   * impression et ne journalise rien — c'est un essai de calage, pas un acte.
   */
  printSample: () => Promise<void>;
  /**
   * Imprime le ticket d'une vente DÉJÀ encaissée et compte l'impression. La vente est écrite
   * avant d'appeler : l'argent est reçu même si l'imprimante tombe en panne, et un ticket se
   * réimprime (en DUPLICATA) alors qu'une vente ne se refait pas.
   * Rend la vente telle qu'elle est en base après le comptage.
   */
  printSale: (sale: Sale) => Promise<Sale>;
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
