import { Lock } from 'lucide-react';
import { writeLockMessage } from '../utils/licenceState';
import { useLicence } from './licenceContext';

/**
 * Le bandeau de lecture seule, au-dessus de chaque page quand la saisie est fermée (D71).
 *
 * Il est permanent et non refermable, à dessein : un message qu'on chasse d'un clic serait oublié
 * dix secondes plus tard, et l'opérateur découvrirait la fermeture en plein encaissement. Il dit
 * d'abord ce qui marche encore, parce que c'est la première inquiétude de quelqu'un qui tient une
 * caisse.
 */
export default function LectureSeule() {
  const { state, loading, error } = useLicence();
  if (loading || error !== null) return null;

  const message = writeLockMessage(state);
  if (message === null) return null;

  return (
    <div
      role="status"
      className="mx-6 mt-4 flex items-start gap-2 rounded-control border border-warning-line bg-warning-soft px-3 py-2 text-sm text-ink"
    >
      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}
