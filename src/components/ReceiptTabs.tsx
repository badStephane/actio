import { NavLink } from 'react-router';

/**
 * Les deux faces des reçus : vérifier une pièce présentée au guichet (geste quotidien) et
 * régler le gabarit (geste rare). Un seul lien dans la barre latérale, deux onglets ici,
 * pour ne pas faire grossir la navigation d'un cran à chaque lot.
 */
const TABS = [
  { to: '/receipts/verify', label: 'Vérifier un reçu' },
  { to: '/receipts', label: 'Gabarit du reçu' },
] as const;

const tabClass = ({ isActive }: { isActive: boolean }): string =>
  [
    'px-3 py-2 text-sm rounded-t-md border-b-2 -mb-px',
    isActive
      ? 'border-brand-600 text-ink font-medium'
      : 'border-transparent text-ink-muted hover:text-ink',
  ].join(' ');

export default function ReceiptTabs() {
  return (
    <nav className="flex gap-1 border-b border-surface-line-soft mb-4" aria-label="Reçus">
      {TABS.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end className={tabClass}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
