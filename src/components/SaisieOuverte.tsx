import { ReactNode } from 'react';
import { Link } from 'react-router';
import { Lock } from 'lucide-react';
import { writeLockMessage } from '../utils/licenceState';
import { useLicence } from './licenceContext';

/**
 * Ferme les écrans de SAISIE quand la licence ne couvre plus l'écriture (D71).
 *
 * Le verrou qui compte est dans la couche données (`assertWritable`) ; celui-ci n'empêche rien de
 * plus. Il évite seulement qu'on remplisse un formulaire de huit champs pour s'entendre refuser à
 * l'enregistrement — ce qui serait la pire façon d'apprendre la nouvelle.
 *
 * Il ne couvre QUE les écrans dont la saisie est l'unique raison d'être. Les listes, la caisse et
 * la clôture restent ouvertes : on y lit, on y exporte, on y réimprime.
 */
export default function SaisieOuverte({ children }: { children: ReactNode }) {
  const { state, loading, error } = useLicence();
  if (loading || error !== null) return <>{children}</>;

  if (writeLockMessage(state) === null) return <>{children}</>;

  return (
    <div className="page">
      <div className="panel mx-auto max-w-2xl p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
        <h1 className="title-2 mt-4">Saisie fermée</h1>
        {/* La raison et le remède sont déjà dans le bandeau, juste au-dessus : les répéter mot
            pour mot donnerait deux fois le même paragraphe sur le même écran. */}
        <p className="mt-2 text-sm text-ink-muted">
          Cette page ne sert qu'à saisir. Le bandeau en haut de l'écran dit pourquoi c'est fermé et
          comment rouvrir ; vos listes, vos exports et vos réimpressions restent accessibles.
        </p>
        <Link to="/" className="btn btn-default mt-6">
          Retour
        </Link>
      </div>
    </div>
  );
}
