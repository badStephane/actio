import { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { WORKSPACE_HOME, Workspace } from '../utils/workspace';
import EspaceFerme from './EspaceFerme';
import { useLicence } from './licenceContext';

/**
 * Garde d'une route appartenant à un espace.
 *
 * Elle est posée sur les ROUTES, pas sur le menu : `App.tsx` monte les deux mondes en permanence
 * pour que les liens profonds marchent, donc cacher une entrée de menu ne fermerait rien.
 *
 * `redirect` est réservé à la page d'accueil `/` : un poste qui n'a acheté que la billetterie ne
 * doit pas être accueilli par une offre au lancement, il doit arriver chez lui.
 */
export default function LicenceGate({
  space,
  redirect = false,
  children,
}: {
  space: Workspace;
  redirect?: boolean;
  children: ReactNode;
}) {
  const { loading, isSpaceOpen, state } = useLicence();

  // Tant que la licence n'est pas lue, on n'affiche ni le contenu ni l'offre : les deux seraient
  // des affirmations qu'on n'a pas encore le droit de faire.
  if (loading) {
    return (
      <div className="page">
        <p className="text-sm text-ink-muted">Vérification de la licence…</p>
      </div>
    );
  }

  if (!isSpaceOpen(space)) {
    const home = state.openSpaces[0];
    if (redirect && home) return <Navigate to={WORKSPACE_HOME[home]} replace />;
    return <EspaceFerme space={space} />;
  }

  return <>{children}</>;
}
