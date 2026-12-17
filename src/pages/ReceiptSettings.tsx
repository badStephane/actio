import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, RotateCcw, TriangleAlert } from 'lucide-react';
import { DEFAULT_RECEIPT_TEMPLATE, receiptQrPayload, ReceiptTemplate } from '../utils/receiptTemplate';
import { useReceiptPrint } from '../components/receiptPrintContext';
import { useReceiptTemplate } from '../components/receiptTemplateContext';
import ReceiptTabs from '../components/ReceiptTabs';
import ReceiptTemplateForm from '../components/ReceiptTemplateForm';
import ReceiptTicket from '../components/ReceiptTicket';
import { PREVIEW_RECEIPT } from '../components/receiptPreviewSample';
import Toast from '../components/Toast';
import { useToast } from '../components/useToast';
import { errorMessage } from '../components/uiFormat';

/** Mêmes options qu'à l'impression : l'aperçu doit montrer le QR tel qu'il sortira. */
const QR_OPTIONS = { type: 'svg', margin: 0, errorCorrectionLevel: 'M' } as const;

const sameTemplate = (a: ReceiptTemplate, b: ReceiptTemplate): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Aperçu du reçu, à la taille réelle.
 *
 * C'est le MÊME composant que le ticket imprimé, au même gabarit : une seule source de vérité,
 * sinon l'aperçu finirait par mentir sur le papier. Le QR est généré une fois, quel que soit le
 * réglage en cours — c'est le ticket qui décide de l'afficher, et l'opérateur qui coche.
 */
const ReceiptPreview = ({ template }: { template: ReceiptTemplate }) => {
  const [qrSvg, setQrSvg] = useState<string>();
  const { printSample, isPrinting } = useReceiptPrint();
  const [printError, setPrintError] = useState<string | null>(null);

  const handleTestPrint = () => {
    setPrintError(null);
    printSample().catch((error: unknown) => {
      setPrintError(errorMessage(error, 'Essai d’impression impossible.'));
    });
  };

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(receiptQrPayload(PREVIEW_RECEIPT), QR_OPTIONS)
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        // Aperçu seulement : un QR manquant ici ne compromet rien. À l'impression, en
        // revanche, l'échec de génération est propagé à l'opérateur.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="w-full @guichet:grow" aria-labelledby="receipt-preview-title">
      <h3 id="receipt-preview-title" className="title-4 flex items-center gap-2">
        <Printer className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        Aperçu à la taille réelle
      </h3>
      <p className="text-xs text-ink-muted mt-1 mb-3">
        Exemple fictif, aux dimensions du papier choisi. Le calage exact se vérifie sur un vrai
        rouleau : les pilotes thermiques décalent souvent de quelques millimètres.
      </p>
      <div className="receipt-preview-frame">
        <ReceiptTicket receipt={PREVIEW_RECEIPT} template={template} qrSvg={qrSvg} isDuplicate={false} />
      </div>

      {/*
        Essai de calage. Il imprime CET exemplaire fictif : aucun reçu n'est émis, aucun numéro
        consommé, aucune impression comptée. Sans cela, essayer l'imprimante ferait sortir le
        prochain vrai reçu en DUPLICATA — le compteur compte la tentative, pas la feuille.
        L'aperçu ci-dessus montre volontairement le reçu SANS le bandeau : c'est la mise en page
        d'un vrai reçu qu'on règle ici, la feuille d'essai y ajoute « SPÉCIMEN · SANS VALEUR ».
      */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-default" onClick={handleTestPrint} disabled={isPrinting}>
          <Printer className="h-4 w-4" aria-hidden="true" />
          Tester l’impression
        </button>
        <span className="text-xs text-ink-muted">
          Imprime cet exemple, marqué « SPÉCIMEN ». Aucun reçu n’est émis ni compté.
        </span>
      </div>

      {printError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {printError}
        </p>
      )}
    </section>
  );
};

interface EditorProps {
  initial: ReceiptTemplate;
  problems: readonly string[];
  loadError: string | null;
  isSaving: boolean;
  save: (template: ReceiptTemplate) => Promise<ReceiptTemplate>;
}

/**
 * Éditeur du gabarit. Monté SEULEMENT une fois le gabarit chargé : son brouillon part donc de la
 * bonne valeur, sans effet de synchronisation qui écraserait une saisie en cours.
 */
const TemplateEditor: React.FC<EditorProps> = ({ initial, problems, loadError, isSaving, save }) => {
  const [draft, setDraft] = useState<ReceiptTemplate>(initial);
  const [saved, setSaved] = useState<ReceiptTemplate>(initial);
  const { toast, showToast, closeToast } = useToast();

  const isDirty = !sameTemplate(draft, saved);

  const handleSave = async () => {
    try {
      const written = await save(draft);
      setDraft(written);
      setSaved(written);
      showToast('success', 'Gabarit du reçu enregistré.');
    } catch (error: unknown) {
      showToast('error', errorMessage(error, "Enregistrement impossible : le gabarit n'a pas été modifié."));
    }
  };

  return (
    <>
      <div className="@container">
        <div className="flex flex-col @guichet:flex-row @guichet:items-start gap-6">
          <section className="w-full max-w-180 @guichet:shrink-0 panel p-4 space-y-4">
            <div>
              <h2 className="title-3">Reçu de paiement</h2>
              <p className="text-xs text-ink-muted mt-1">
                Ce gabarit s'applique à tous les reçus imprimés depuis une inscription. Il est
                enregistré dans la base, donc emporté par les sauvegardes.
              </p>
            </div>

            {loadError && (
              <p className="flex items-start gap-2 text-xs text-ink-soft" role="status">
                <TriangleAlert className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                {loadError}
              </p>
            )}

            {problems.length > 0 && (
              <div role="status" className="text-xs text-ink-soft space-y-1">
                <p className="flex items-center gap-2 font-medium">
                  <TriangleAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  Réglages rétablis par défaut
                </p>
                <ul className="list-disc pl-6 space-y-0.5">
                  {problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            )}

            <ReceiptTemplateForm
              value={draft}
              onChange={setDraft}
              onLogoError={(message) => showToast('error', message)}
              disabled={isSaving}
            />

            <div className="flex items-center gap-2 border-t border-surface-line-soft pt-4">
              <button type="button" className="btn btn-primary" disabled={isSaving || !isDirty} onClick={handleSave}>
                Enregistrer
              </button>
              <button
                type="button"
                className="btn btn-default"
                disabled={isSaving}
                onClick={() => setDraft(DEFAULT_RECEIPT_TEMPLATE)}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Valeurs par défaut
              </button>
              {isDirty && <span className="text-xs text-ink-muted">Modifications non enregistrées</span>}
            </div>
          </section>

          <ReceiptPreview template={draft} />
        </div>
      </div>

      {/*
        Le Toast est rendu HORS du conteneur : un `container-type` crée un bloc englobant pour
        les descendants en `position: fixed`, et le toast cesserait d'être ancré à la fenêtre.
        Même piège que sur la page Nouvelle inscription.
      */}
      <Toast open={toast.open} variant={toast.variant} message={toast.message} onClose={closeToast} />
    </>
  );
};

const ReceiptSettings: React.FC = () => {
  const { template, problems, isLoaded, isSaving, loadError, save } = useReceiptTemplate();

  return (
    <div className="page short:py-3">
      <ReceiptTabs />
      {isLoaded ? (
        <TemplateEditor
          initial={template}
          problems={problems}
          loadError={loadError}
          isSaving={isSaving}
          save={save}
        />
      ) : (
        <p className="text-sm text-ink-muted">Chargement du gabarit…</p>
      )}
    </div>
  );
};

export default ReceiptSettings;
