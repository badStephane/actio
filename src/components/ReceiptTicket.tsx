import { Receipt } from '../utils/receipts';
import { formatReceiptNumber } from '../utils/receipts';
import { ReceiptTemplate } from '../utils/receiptTemplate';
import { formatAmount, formatDateShort } from './uiFormat';
import { paymentLabel } from './paymentMeta';

interface ReceiptTicketProps {
  receipt: Receipt;
  template: ReceiptTemplate;
  /** SVG du QR déjà généré : l'impression ne peut pas attendre un rendu asynchrone. */
  qrSvg?: string;
  /** Vrai dès la deuxième impression : le papier doit le dire. */
  isDuplicate: boolean;
  /**
   * Feuille d'essai : aucun reçu n'a été émis, rien n'est compté. Le bandeau est obligatoire —
   * une feuille d'essai qui ressemble à un reçu finirait par être remise à quelqu'un.
   */
  isSpecimen?: boolean;
}

const Separator = () => <div className="receipt-sep" aria-hidden="true" />;

const Line = ({ label, value }: { label: string; value: string }) => (
  <div className="receipt-line">
    <span className="receipt-line-label">{label}</span>
    <span className="receipt-line-value">{value}</span>
  </div>
);

/**
 * Le ticket tel qu'il sort de l'imprimante.
 *
 * Tout ce qui s'affiche vient de `receipt.snapshot`, jamais de l'inscription : le reçu montre
 * ce qui a été encaissé, pas l'état actuel de la fiche. Ce composant sert AUSSI d'aperçu dans
 * les réglages (lot 2) : une seule source de vérité, sinon l'aperçu mentirait sur le papier.
 */
export default function ReceiptTicket({ receipt, template, qrSvg, isDuplicate, isSpecimen = false }: ReceiptTicketProps) {
  const { snapshot } = receipt;
  const fullName = `${snapshot.lastName} ${snapshot.firstName}`.trim();

  return (
    <div className="receipt" style={{ width: `${template.widthMm}mm` }}>
      <div className="receipt-body">
        {isSpecimen && <div className="receipt-specimen">SPÉCIMEN · SANS VALEUR</div>}
        {isDuplicate && <div className="receipt-duplicata">DUPLICATA</div>}

        {template.logoDataUrl && (
          /*
            Logo : chargé et décodé AVANT l'ordre d'impression (voir preloadPrintImage).
            `<img>` et non fond CSS : les fonds d'impression sont désactivés par défaut dans
            les navigateurs, le logo partirait au blanc.
          */
          <div className="receipt-logo">
            <img src={template.logoDataUrl} alt="" />
          </div>
        )}

        {template.headerLines.map((line, i) => (
          <div key={i} className="receipt-header">
            {line}
          </div>
        ))}

        <Separator />

        <div className="receipt-number">N° {formatReceiptNumber(receipt.number)}</div>
        <div className="receipt-date">{formatDateShort(snapshot.registrationDate)}</div>

        <Separator />

        <div className="receipt-name">{fullName}</div>
        {template.showPhone && snapshot.phone && <div className="receipt-sub">{snapshot.phone}</div>}
        {template.showAddress && snapshot.address && <div className="receipt-sub">{snapshot.address}</div>}

        <Separator />

        <Line label="Activité" value={snapshot.activityName} />
        {template.showPayment && <Line label="Paiement" value={paymentLabel(snapshot.paymentType)} />}

        <Separator />

        <div className="receipt-total">
          <span>MONTANT</span>
          <span>{formatAmount(snapshot.amount)}</span>
        </div>

        {template.showQr && qrSvg && (
          <>
            <Separator />
            {/*
              SVG injecté : il sort de la bibliothèque qrcode, pas d'une saisie ni de la base.
              Un QR en <img src="data:..."> peut arriver après l'ordre d'impression ; en SVG
              inline, il est dans le document au moment où window.print() part.
            */}
            <div className="receipt-qr" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          </>
        )}

        {template.footerLines.length > 0 && <Separator />}
        {template.footerLines.map((line, i) => (
          <div key={i} className="receipt-footer">
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}
