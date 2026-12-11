import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_RECEIPT_TEMPLATE, ReceiptTemplate } from '../utils/receiptTemplate';
import { loadReceiptTemplate, saveReceiptTemplate } from '../utils/receiptTemplateStore';
import { ReceiptTemplateContext, ReceiptTemplateContextValue } from './receiptTemplateContext';

/**
 * Détient le gabarit du reçu pour toute l'application : une seule source de vérité, partagée
 * par l'impression et par l'écran de réglages. Sans cela l'aperçu mentirait sur le papier dès
 * le premier enregistrement.
 *
 * Un échec de lecture ne bloque pas : on garde le gabarit par défaut et on expose l'erreur.
 * Refuser d'imprimer un reçu parce qu'un réglage de papeterie est illisible serait une mauvaise
 * affaire pour l'opérateur ; l'écran de réglages, lui, affiche le problème.
 */
export default function ReceiptTemplateProvider({ children }: { children: ReactNode }) {
  const [template, setTemplate] = useState<ReceiptTemplate>(DEFAULT_RECEIPT_TEMPLATE);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadReceiptTemplate()
      .then((parsed) => {
        if (cancelled) return;
        setTemplate(parsed.template);
        setProblems(parsed.problems);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const detail = error instanceof Error ? error.message : String(error);
        setLoadError(`Gabarit du reçu illisible, valeurs par défaut appliquées : ${detail}`);
      })
      .finally(() => {
        // Chargé même en cas d'échec : l'écran doit s'ouvrir sur les valeurs par défaut.
        if (!cancelled) setIsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(async (next: ReceiptTemplate): Promise<ReceiptTemplate> => {
    setIsSaving(true);
    try {
      const written = await saveReceiptTemplate(next);
      setTemplate(written);
      // Ce qui vient d'être écrit est valide : les anciens signalements n'ont plus cours.
      setProblems([]);
      setLoadError(null);
      return written;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const value = useMemo<ReceiptTemplateContextValue>(
    () => ({ template, problems, isLoaded, isSaving, loadError, save }),
    [template, problems, isLoaded, isSaving, loadError, save]
  );

  return <ReceiptTemplateContext.Provider value={value}>{children}</ReceiptTemplateContext.Provider>;
}
