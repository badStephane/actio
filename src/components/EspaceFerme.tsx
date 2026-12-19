import { Link } from 'react-router';
import { AlertCircle, CheckCircle2, FileUp, Lock } from 'lucide-react';
import { WORKSPACE_HOME, WORKSPACE_LABELS, Workspace } from '../utils/workspace';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../utils/support';
import { useLicence } from './licenceContext';
import { useLicenceImport } from './useLicenceImport';

/**
 * Ce qu'on affiche à la place d'un espace que la licence ne couvre pas (D75).
 *
 * Jamais un 404 et jamais une porte muette : l'opérateur doit comprendre qu'il ne s'agit pas
 * d'une panne, savoir ce que cet espace ferait, et pouvoir installer sa licence sur-le-champ.
 *
 * Il n'y a rien à protéger derrière un espace jamais acheté — aucune donnée n'y a jamais été
 * saisie. C'est la différence avec un essai terminé ou une licence échue, où la lecture et
 * l'export restent ouverts (D71).
 */

const PITCH: Record<Workspace, string> = {
  inscriptions:
    'Inscrire des participants aux activités, encaisser les règlements, imprimer les reçus et suivre qui a payé.',
  billetterie:
    "Vendre des tickets à l'entrée d'une soirée, tenir une caisse par poste de vente et clôturer la recette en fin de nuit.",
};

export default function EspaceFerme({ space }: { space: Workspace }) {
  const { state } = useLicence();
  const { isImporting, error, installed, run } = useLicenceImport();
  const other = state.openSpaces[0];

  return (
    <div className="page">
      <div className="panel p-8 max-w-2xl mx-auto text-center">
        <Lock className="h-8 w-8 mx-auto text-ink-muted" aria-hidden="true" />
        <h1 className="title-2 mt-4">Espace {WORKSPACE_LABELS[space]}</h1>
        <p className="text-sm text-ink-muted mt-2">
          Cet espace n’est pas compris dans la licence de ce poste. Rien n’est en panne : il n’a
          simplement jamais été ouvert ici.
        </p>

        <p className="text-sm mt-6">{PITCH[space]}</p>

        {state.licence && (
          <p className="text-sm text-ink-muted mt-6">
            Licence en cours : <strong>{state.licence.organisation || 'sans nom'}</strong>, qui ouvre{' '}
            {state.licence.spaces.map((s) => WORKSPACE_LABELS[s]).join(' et ')}.
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={() => void run()} className="btn btn-primary" disabled={isImporting}>
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            {isImporting ? 'Vérification…' : 'Importer une licence'}
          </button>
          {other && (
            <Link to={WORKSPACE_HOME[other]} className="btn btn-default">
              Retour à {WORKSPACE_LABELS[other]}
            </Link>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm text-danger mt-4 flex items-start gap-2 justify-center">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        {installed && (
          <p role="status" className="text-sm text-ink-muted mt-4 flex items-center gap-2 justify-center">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Licence de {installed} installée.
          </p>
        )}

        <p className="text-xs text-ink-muted mt-6">
          Pour ouvrir cet espace, demandez une licence à <strong>{SUPPORT_EMAIL}</strong> ou au{' '}
          <strong>{SUPPORT_PHONE}</strong>, puis importez le fichier reçu avec le bouton ci-dessus.
        </p>
      </div>
    </div>
  );
}
