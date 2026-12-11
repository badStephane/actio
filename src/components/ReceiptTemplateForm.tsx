import React, { useId, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import {
  MAX_TEMPLATE_LINES,
  MAX_TEMPLATE_LINE_CHARS,
  normalizeTemplateLines,
  RECEIPT_WIDTHS_MM,
  ReceiptTemplate,
  ReceiptWidthMm,
  templateLinesToText,
} from '../utils/receiptTemplate';
import { LOGO_ACCEPT, LOGO_MAX_KILOBYTES, readLogoFile } from '../utils/receiptLogo';
import { errorMessage } from './uiFormat';

interface ReceiptTemplateFormProps {
  value: ReceiptTemplate;
  onChange: (next: ReceiptTemplate) => void;
  onLogoError: (message: string) => void;
  disabled: boolean;
}

/** Zone imprimable par largeur de papier, pour que l'opérateur sache ce qu'il règle. */
const PRINTABLE_MM: Record<ReceiptWidthMm, number> = { 58: 48, 80: 72 };

const FIELD_TOGGLES: { key: 'showPhone' | 'showAddress' | 'showPayment' | 'showQr'; label: string; hint: string }[] = [
  { key: 'showPhone', label: 'Téléphone', hint: 'Le numéro de la personne inscrite.' },
  { key: 'showAddress', label: 'Adresse', hint: 'Utile pour un contrôle, encombrant sinon.' },
  { key: 'showPayment', label: 'Mode de paiement', hint: 'Wave, espèces ou Orange Money.' },
  { key: 'showQr', label: 'QR code', hint: "Numéro et identifiant du reçu, lisibles à l'entrée." },
];

/**
 * Champs du gabarit. Purement présentationnel : l'état vit dans l'écran, qui s'en sert aussi
 * pour l'aperçu — une seule valeur pour les deux, sinon l'aperçu mentirait.
 *
 * Les lignes sont normalisées à chaque frappe (élaguées, bornées) : l'opérateur voit tout de
 * suite ce qui tiendra sur le papier plutôt que de le découvrir à l'enregistrement.
 */
const ReceiptTemplateForm: React.FC<ReceiptTemplateFormProps> = ({ value, onChange, onLogoError, disabled }) => {
  const headerId = useId();
  const footerId = useId();
  const widthId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isReadingLogo, setIsReadingLogo] = useState(false);

  const setLines = (field: 'headerLines' | 'footerLines', text: string) =>
    onChange({ ...value, [field]: normalizeTemplateLines(text) });

  const pickLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Le champ est réinitialisé pour que choisir deux fois le même fichier déclenche bien.
    event.target.value = '';
    if (!file) return;
    setIsReadingLogo(true);
    try {
      onChange({ ...value, logoDataUrl: await readLogoFile(file) });
    } catch (error: unknown) {
      onLogoError(errorMessage(error, 'Logo illisible : fichier refusé.'));
    } finally {
      setIsReadingLogo(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor={widthId} className="text-xs font-medium text-ink-soft">
          Largeur du papier
        </label>
        <p className="text-xs text-ink-muted mb-2">
          Celle du rouleau, pas celle de l'impression : {PRINTABLE_MM[value.widthMm]} mm sont
          réellement imprimables sur un rouleau de {value.widthMm} mm.
        </p>
        <select
          id={widthId}
          value={value.widthMm}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, widthMm: Number(e.target.value) as ReceiptWidthMm })}
          className="input-field"
        >
          {RECEIPT_WIDTHS_MM.map((mm) => (
            <option key={mm} value={mm}>
              {mm} mm
            </option>
          ))}
        </select>
      </div>

      <div className="border-t border-surface-line-soft pt-4">
        <label htmlFor={headerId} className="text-xs font-medium text-ink-soft">
          En-tête
        </label>
        <p className="text-xs text-ink-muted mb-2">
          Le nom de votre organisation, une ligne par ligne du ticket. {MAX_TEMPLATE_LINES} lignes
          au plus, {MAX_TEMPLATE_LINE_CHARS} caractères par ligne.
        </p>
        <textarea
          id={headerId}
          rows={MAX_TEMPLATE_LINES}
          disabled={disabled}
          value={templateLinesToText(value.headerLines)}
          onChange={(e) => setLines('headerLines', e.target.value)}
          className="input-field font-mono"
        />
      </div>

      <div>
        <label htmlFor={footerId} className="text-xs font-medium text-ink-soft">
          Pied de page
        </label>
        <p className="text-xs text-ink-muted mb-2">Laissez vide pour n'imprimer aucun pied de page.</p>
        <textarea
          id={footerId}
          rows={MAX_TEMPLATE_LINES}
          disabled={disabled}
          value={templateLinesToText(value.footerLines)}
          onChange={(e) => setLines('footerLines', e.target.value)}
          className="input-field font-mono"
        />
      </div>

      <div className="border-t border-surface-line-soft pt-4">
        <span className="text-xs font-medium text-ink-soft">Logo</span>
        <p className="text-xs text-ink-muted mb-2">
          PNG ou JPEG, {LOGO_MAX_KILOBYTES} ko au plus. Un dessin au trait, noir sur blanc : une
          photo ou un dégradé sortira en pointillés sales sur une imprimante thermique.
        </p>
        <div className="flex items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept={LOGO_ACCEPT}
            onChange={pickLogo}
            className="sr-only"
            aria-label="Choisir un fichier de logo"
          />
          <button
            type="button"
            className="btn btn-default"
            disabled={disabled || isReadingLogo}
            onClick={() => fileRef.current?.click()}
          >
            <ImageUp className="h-4 w-4" aria-hidden="true" />
            {value.logoDataUrl ? 'Remplacer le logo' : 'Choisir un logo'}
          </button>
          {value.logoDataUrl && (
            <button
              type="button"
              className="btn btn-default"
              disabled={disabled}
              onClick={() => onChange({ ...value, logoDataUrl: null })}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Retirer
            </button>
          )}
        </div>
      </div>

      <fieldset className="border-t border-surface-line-soft pt-4">
        <legend className="text-xs font-medium text-ink-soft">Champs imprimés</legend>
        <div className="mt-2 space-y-2">
          {FIELD_TOGGLES.map(({ key, label, hint }) => (
            <label key={key} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={value[key]}
                disabled={disabled}
                onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                {label}
                <span className="block text-xs text-ink-muted">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
};

export default ReceiptTemplateForm;
