import React from 'react';
import { Ban, CircleCheckBig, CircleExclamationPoint, Printer, TriangleAlert } from 'lucide-react';
import { SaleVerificationResult } from '../utils/saleVerifyStore';
import { formatSaleNumber } from '../utils/saleSnapshot';
import { formatAmount, formatDateShort, formatSaleTime } from './uiFormat';
import { paymentLabel } from './paymentMeta';

interface SaleVerifyResultProps {
  result: SaleVerificationResult;
}

const Notice = ({
  tone,
  title,
  children,
}: {
  tone: 'danger' | 'warning';
  title: string;
  children: React.ReactNode;
}) => (
  <div
    role="status"
    className={`panel p-4 flex items-start gap-3 ${
      tone === 'danger' ? 'border-danger-line' : 'border-warning-line'
    }`}
  >
    {tone === 'danger' ? (
      <CircleExclamationPoint className="h-5 w-5 text-danger shrink-0 mt-0.5" aria-hidden="true" />
    ) : (
      <TriangleAlert className="h-5 w-5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
    )}
    <div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="text-sm text-ink-muted mt-0.5">{children}</p>
    </div>
  </div>
);

/**
 * Le verdict sur un ticket de soirée présenté.
 *
 * L'écran montre l'instantané GELÉ (D32) : ce qui a été annoncé au client et encaissé, pas ce que
 * les catégories valent aujourd'hui. Une vente annulée le dit en premier et en grand — c'est la
 * seule information qui change une décision à l'entrée.
 */
const SaleVerifyResult: React.FC<SaleVerifyResultProps> = ({ result }) => {
  if (result.status === 'invalid') {
    return (
      <Notice tone="warning" title="Saisie illisible">
        Scannez le QR du ticket, ou tapez le numéro imprimé en clair, par exemple E1-0042.
      </Notice>
    );
  }

  if (result.status === 'unknown') {
    return (
      <Notice tone="danger" title={`Aucun ticket ${formatSaleNumber(result.postCode, result.number)}`}>
        Ce numéro n'existe pas sur ce poste. Vérifiez le code du poste imprimé devant le numéro.
      </Notice>
    );
  }

  if (result.status === 'other_post') {
    return (
      <Notice tone="warning" title={`Ticket vendu par le poste ${result.soldBy}`}>
        Les postes ne partagent pas leurs ventes : ce ticket se vérifie sur la machine qui l'a émis.
      </Notice>
    );
  }

  if (result.status === 'mismatch') {
    return (
      <Notice tone="danger" title="Le QR ne correspond pas à ce numéro">
        Tapez le numéro imprimé en clair sous le QR plutôt que de scanner : le papier présenté n'est
        peut-être pas celui de cette vente.
      </Notice>
    );
  }

  const { sale, activityName, isVoided } = result;
  const { snapshot } = sale;
  const renamed = activityName !== '' && activityName !== snapshot.activityName;

  return (
    <div className="panel p-4 space-y-3">
      <div className="flex items-start gap-3">
        {isVoided ? (
          <Ban className="h-5 w-5 text-danger shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <CircleCheckBig className="h-5 w-5 text-success shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">
            {isVoided ? 'Vente annulée' : 'Ticket vérifié'} ·{' '}
            <span className="tabular-nums">{formatSaleNumber(sale.postCode, sale.number)}</span>
          </p>
          {isVoided && (
            <p className="text-sm text-danger mt-0.5">
              Cette vente a été annulée{sale.voidReason ? ` : ${sale.voidReason}` : ''}. L'argent est sorti
              des totaux de la soirée.
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-surface-line-soft pt-3 space-y-1">
        <p className="text-sm font-semibold text-ink">{snapshot.activityName}</p>
        {snapshot.activityDate && (
          <p className="text-sm text-ink-muted tabular-nums">{formatDateShort(snapshot.activityDate)}</p>
        )}
        <p className="text-sm text-ink-muted tabular-nums">Vendu le {formatSaleTime(sale.soldAt)}</p>
        {renamed && (
          <p className="text-sm text-ink-muted">
            La soirée s'appelle aujourd'hui « {activityName} ». Le ticket garde le nom annoncé au client.
          </p>
        )}
      </div>

      <ul className="border-t border-surface-line-soft pt-3 space-y-1">
        {snapshot.lines.map((line) => (
          <li key={line.ticketTypeId} className="flex items-center justify-between gap-2 text-sm">
            <span className="text-ink">
              {line.quantity} × {line.label}
            </span>
            <span className="text-ink tabular-nums">{formatAmount(line.quantity * line.unitPrice)}</span>
          </li>
        ))}
      </ul>

      <div className="border-t border-surface-line-soft pt-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm text-ink-muted">{paymentLabel(sale.paymentType)}</span>
        <span className="text-lg font-extrabold text-ink tabular-nums">{formatAmount(sale.total)}</span>
      </div>

      {sale.printCount > 1 && (
        <p className="text-sm text-ink-muted inline-flex items-center gap-1">
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          Ticket imprimé {sale.printCount} fois : les exemplaires après le premier portent DUPLICATA.
        </p>
      )}
    </div>
  );
};

export default SaleVerifyResult;
