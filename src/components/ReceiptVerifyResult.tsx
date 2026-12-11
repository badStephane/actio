import { CircleCheck, CircleHelp, Pencil, TriangleAlert, Unlink } from 'lucide-react';
import { Registration } from '../types';
import { Receipt, formatReceiptNumber } from '../utils/receipts';
import { ComparableField } from '../utils/receiptVerification';
import { VerificationResult } from '../utils/receiptVerifyStore';
import { paymentLabel } from './paymentMeta';
import { formatAmount, formatDateShort } from './uiFormat';

/**
 * Le verdict, et sa mise en forme. Aucune lecture ici.
 *
 * Le ton compte autant que le contenu : une différence entre le papier et l'inscription
 * d'aujourd'hui n'est PAS une accusation. L'instantané est gelé exprès pour que les
 * corrections se voient (D32) ; corriger un montant mal saisi est un acte normal. L'écran
 * montre donc les deux valeurs et laisse l'opérateur juger.
 */
const FIELD_LABELS: Record<ComparableField, string> = {
  lastName: 'Nom',
  firstName: 'Prénom',
  phone: 'Téléphone',
  address: 'Adresse',
  registrationDate: 'Date',
  activityName: 'Activité',
  paymentType: 'Paiement',
  amount: 'Montant',
};

const snapshotValue = (receipt: Receipt, field: ComparableField): string => {
  const s = receipt.snapshot;
  switch (field) {
    case 'amount':
      return formatAmount(s.amount);
    case 'paymentType':
      return paymentLabel(s.paymentType);
    case 'registrationDate':
      return formatDateShort(s.registrationDate);
    default:
      return s[field];
  }
};

const todayValue = (registration: Registration, activityName: string, field: ComparableField): string => {
  switch (field) {
    case 'amount':
      return formatAmount(registration.amount);
    case 'paymentType':
      return paymentLabel(registration.paymentType);
    case 'registrationDate':
      return formatDateShort(registration.registrationDate);
    case 'activityName':
      return activityName.length > 0 ? activityName : 'activité introuvable';
    default:
      return registration[field];
  }
};

const Banner = ({
  tone,
  icon,
  title,
  children,
}: {
  tone: 'ok' | 'warn' | 'info';
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) => {
  const toneClass = {
    ok: 'border-emerald-600/40 bg-emerald-600/5',
    warn: 'border-amber-600/40 bg-amber-600/5',
    info: 'border-surface-line-soft bg-surface-subtle',
  }[tone];
  return (
    <div role="status" className={`rounded-card border p-3 ${toneClass}`}>
      <p className="flex items-center gap-2 text-sm font-medium">
        {icon}
        {title}
      </p>
      {children && <div className="mt-1 text-xs text-ink-soft">{children}</div>}
    </div>
  );
};

/** Ce qui a été imprimé, champ par champ, avec la valeur d'aujourd'hui quand elle diffère. */
const SnapshotTable = ({
  receipt,
  registration,
  activityName,
  changed,
}: {
  receipt: Receipt;
  registration: Registration | null;
  activityName: string;
  changed: readonly ComparableField[];
}) => (
  <table className="w-full text-sm">
    <caption className="sr-only">Contenu du reçu, et valeurs actuelles de l’inscription</caption>
    <thead>
      <tr className="text-xs text-ink-muted text-left">
        <th scope="col" className="py-1 font-medium">Champ</th>
        <th scope="col" className="py-1 font-medium">Sur le reçu</th>
        <th scope="col" className="py-1 font-medium">Aujourd’hui</th>
      </tr>
    </thead>
    <tbody>
      {(Object.keys(FIELD_LABELS) as ComparableField[]).map((field) => {
        const isChanged = changed.includes(field);
        return (
          <tr key={field} className="border-t border-surface-line-soft align-top">
            <th scope="row" className="py-1.5 pr-3 font-normal text-ink-muted">{FIELD_LABELS[field]}</th>
            <td className={`py-1.5 pr-3 ${isChanged ? 'font-medium' : ''}`}>{snapshotValue(receipt, field)}</td>
            <td className="py-1.5 text-ink-soft">
              {registration === null ? (
                <span aria-hidden="true">—</span>
              ) : isChanged ? (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {todayValue(registration, activityName, field)}
                </span>
              ) : (
                <span className="text-ink-muted">identique</span>
              )}
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
);

const printSummary = (printCount: number): string => {
  if (printCount === 0) return 'Jamais imprimé : ce papier ne vient pas d’Actio.';
  if (printCount === 1) return '1 impression : c’est l’original.';
  return `${printCount} impressions : des duplicatas circulent, l’original est le premier tirage.`;
};

export default function ReceiptVerifyResult({ result }: { result: VerificationResult }) {
  if (result.status === 'invalid') {
    return (
      <Banner tone="warn" icon={<TriangleAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />} title="Saisie illisible">
        Tapez le numéro imprimé en clair sous le QR, par exemple <strong>0012</strong>, ou scannez
        le QR entier.
      </Banner>
    );
  }

  if (result.status === 'unknown') {
    return (
      <Banner
        tone="warn"
        icon={<CircleHelp className="h-4 w-4 text-amber-600" aria-hidden="true" />}
        title={`Aucun reçu ne porte le numéro ${result.number}`}
      >
        Soit le numéro a été mal lu, soit ce papier n’a pas été émis par ce poste. Les reçus de ce
        poste sont numérotés en série depuis 1.
      </Banner>
    );
  }

  if (result.status === 'mismatch') {
    return (
      <Banner
        tone="warn"
        icon={<TriangleAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />}
        title={`Le QR ne correspond pas au reçu n° ${formatReceiptNumber(result.number)}`}
      >
        Le numéro existe, mais l’identifiant du QR n’est pas le sien. Tapez le numéro imprimé en
        clair pour voir le reçu réellement enregistré sous ce numéro.
      </Banner>
    );
  }

  const { receipt, registration, activityName, changed } = result;
  const issuedAt = new Date(receipt.issuedAt).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-3">
      {changed.length === 0 ? (
        <Banner
          tone="ok"
          icon={<CircleCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
          title={`Reçu n° ${formatReceiptNumber(receipt.number)} : le papier concorde`}
        >
          Émis le {issuedAt}. {printSummary(receipt.printCount)}
        </Banner>
      ) : (
        <Banner
          tone="warn"
          icon={<Pencil className="h-4 w-4 text-amber-600" aria-hidden="true" />}
          title={`Reçu n° ${formatReceiptNumber(receipt.number)} : l’inscription a été modifiée depuis`}
        >
          Le reçu reste la pièce de référence : il porte ce qui a été encaissé le jour de
          l’émission. Émis le {issuedAt}. {printSummary(receipt.printCount)}
        </Banner>
      )}

      {registration === null && (
        <Banner
          tone="info"
          icon={<Unlink className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
          title="Inscription supprimée depuis l’émission"
        >
          Le reçu survit détaché, avec son numéro et son contenu intacts. Il n’y a plus
          d’inscription à comparer.
        </Banner>
      )}

      <SnapshotTable
        receipt={receipt}
        registration={registration}
        activityName={activityName}
        changed={changed}
      />
    </div>
  );
}
