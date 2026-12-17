import { Sale } from '../utils/sales';
import { formatSaleNumber } from '../utils/saleSnapshot';
import { ReceiptTemplate } from '../utils/receiptTemplate';
import { formatAmount, formatDateShort, formatSaleTime } from './uiFormat';
import { paymentLabel } from './paymentMeta';

interface SaleTicketProps {
  sale: Sale;
  template: ReceiptTemplate;
  /** SVG du QR déjà généré : l'impression ne peut pas attendre un rendu asynchrone. */
  qrSvg?: string;
  /** Vrai dès la deuxième impression : le papier doit le dire. */
  isDuplicate: boolean;
}

const Separator = () => <div className="receipt-sep" aria-hidden="true" />;

/**
 * Le ticket de caisse tel qu'il sort de l'imprimante.
 *
 * Même papeterie que le reçu d'inscription — même gabarit, mêmes classes, même hôte
 * d'impression : l'organisation n'a qu'un en-tête et qu'un logo, quel que soit le métier.
 *
 * Tout vient de `sale.snapshot`, jamais des catégories vivantes (D32) : baisser le prix du VIP à
 * minuit ne doit pas réécrire le ticket de 22 h. Les lignes sont imprimées dans l'ordre du
 * panier, celui où l'opérateur les a annoncées au client.
 */
export default function SaleTicket({ sale, template, qrSvg, isDuplicate }: SaleTicketProps) {
  const { snapshot } = sale;

  return (
    <div className="receipt" style={{ width: `${template.widthMm}mm` }}>
      <div className="receipt-body">
        {isDuplicate && <div className="receipt-duplicata">DUPLICATA</div>}

        {template.logoDataUrl && (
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

        <div className="receipt-number">N° {formatSaleNumber(sale.postCode, sale.number)}</div>
        <div className="receipt-name">{snapshot.activityName}</div>
        {snapshot.activityDate && <div className="receipt-sub">{formatDateShort(snapshot.activityDate)}</div>}
        {/* L'heure de la vente, pas celle de l'impression : un duplicata tiré à 3 h doit porter
            l'heure où l'argent a été reçu. */}
        <div className="receipt-date">{formatSaleTime(sale.soldAt)}</div>

        <Separator />

        {snapshot.lines.map((line) => (
          <div key={line.ticketTypeId} className="receipt-line">
            <span className="receipt-line-label">
              {line.quantity} × {line.label}
            </span>
            <span className="receipt-line-value">{formatAmount(line.quantity * line.unitPrice)}</span>
          </div>
        ))}

        <Separator />

        <div className="receipt-total">
          <span>TOTAL</span>
          <span>{formatAmount(sale.total)}</span>
        </div>

        {template.showPayment && (
          <div className="receipt-line">
            <span className="receipt-line-label">Paiement</span>
            <span className="receipt-line-value">{paymentLabel(sale.paymentType)}</span>
          </div>
        )}

        {template.showQr && qrSvg && (
          <>
            <Separator />
            {/* SVG injecté : il sort de la bibliothèque qrcode, pas d'une saisie ni de la base. */}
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
