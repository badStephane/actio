import { createContext, useContext } from 'react';
import type { ReceiptTemplate } from '../utils/receiptTemplate';

export interface ReceiptTemplateContextValue {
  /** Jamais nul : un gabarit illisible retombe sur les valeurs par défaut. */
  template: ReceiptTemplate;
  /** Champs abîmés en base, retombés sur leur défaut. À afficher dans les réglages. */
  problems: readonly string[];
  /**
   * Vrai dès que la première lecture est terminée, succès ou échec. L'écran de réglages attend
   * ce drapeau pour monter son éditeur : son brouillon est alors initialisé à la bonne valeur,
   * sans effet de synchronisation.
   */
  isLoaded: boolean;
  isSaving: boolean;
  /**
   * Échec de lecture du gabarit. Il NE bloque pas l'impression : on imprime avec les valeurs
   * par défaut plutôt que de refuser un reçu à cause d'un réglage de papeterie.
   */
  loadError: string | null;
  /** Enregistre le gabarit et rend la version réellement écrite (lignes normalisées). */
  save: (template: ReceiptTemplate) => Promise<ReceiptTemplate>;
}

export const ReceiptTemplateContext = createContext<ReceiptTemplateContextValue | null>(null);

export const useReceiptTemplate = (): ReceiptTemplateContextValue => {
  const value = useContext(ReceiptTemplateContext);
  if (!value) {
    throw new Error('useReceiptTemplate doit être appelé dans <ReceiptPrintProvider>.');
  }
  return value;
};
