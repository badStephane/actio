import { AlertCircle, BadgeCheck, CheckCircle2, FileUp } from 'lucide-react';
import type { Licence } from '../utils/licence';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../utils/support';
import { WORKSPACE_LABELS } from '../utils/workspace';
import { useLicence } from './licenceContext';
import { useLicenceImport } from './useLicenceImport';

/**
 * La licence dans les Préférences : ce que ce poste a le droit d'ouvrir, et par où l'installer.
 *
 * C'est le seul endroit qui dit TOUT : type, postes couverts, espaces, échéance. L'opérateur doit
 * pouvoir lire ces quatre lignes au téléphone sans ouvrir de fichier.
 */

const dateFr = (ms: number): string => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(ms));

const spacesFr = (licence: Licence): string =>
  licence.spaces.map((space) => WORKSPACE_LABELS[space]).join(' et ');

/** « Organisation, 3 postes » ou « Poste unique » : le nombre ne s'applique qu'au premier type. */
const kindFr = (licence: Licence): string => {
  if (licence.kind === 'poste') return 'Poste unique';
  return licence.posts === null ? 'Organisation' : `Organisation, ${licence.posts} poste${licence.posts > 1 ? 's' : ''}`;
};

export default function LicenceSection() {
  const { state, loading, error } = useLicence();
  const { isImporting, error: importError, installed, run } = useLicenceImport();
  const { licence } = state;

  return (
    <div className="border-t border-surface-line-soft pt-4">
      <div className="flex items-center gap-2 mb-2">
        <BadgeCheck className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
        <h4 className="title-4">Licence</h4>
      </div>

      {loading && <p className="text-xs text-ink-muted mb-2">Lecture en cours…</p>}

      {error !== null && (
        <p role="alert" className="text-xs text-danger mb-2">
          La licence n’a pas pu être lue ({error}). Rien n’est fermé pour autant : signalez-le, mais
          continuez à travailler.
        </p>
      )}

      {!loading && error === null && (
        <dl className="text-xs text-ink-muted mb-2 space-y-0.5">
          {state.kind === 'essai' && (
            <div>
              <dt className="inline font-medium text-ink-soft">Essai : </dt>
              <dd className="inline">
                il reste {state.trialDaysLeft} jour{state.trialDaysLeft > 1 ? 's' : ''} sur 30. Les deux
                espaces sont ouverts.
              </dd>
            </div>
          )}
          {state.kind === 'version_non_couverte' && (
            <div>
              <dt className="inline font-medium text-ink-soft">Version non couverte. </dt>
              <dd className="inline">
                Cette licence vaut pour les {licence?.major}.x. Vos données restent lisibles et
                exportables ; demandez une licence pour cette version.
              </dd>
            </div>
          )}
          {state.kind === 'echue' && (
            <div>
              <dt className="inline font-medium text-ink-soft">Licence échue. </dt>
              <dd className="inline">Vos données restent lisibles et exportables.</dd>
            </div>
          )}
          {state.kind === 'essai_termine' && (
            <div>
              <dt className="inline font-medium text-ink-soft">Essai terminé. </dt>
              <dd className="inline">
                Vos données restent lisibles et exportables. Importez une licence pour continuer à saisir.
              </dd>
            </div>
          )}
          {licence && (
            <>
              <div>
                <dt className="inline font-medium text-ink-soft">Organisation : </dt>
                <dd className="inline">{licence.organisation || 'sans nom'}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-ink-soft">Type : </dt>
                <dd className="inline">{kindFr(licence)}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-ink-soft">Espaces ouverts : </dt>
                <dd className="inline">{spacesFr(licence)}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-ink-soft">Couvre : </dt>
                <dd className="inline">les {licence.major}.x, sans limite de durée</dd>
              </div>
              <div>
                <dt className="inline font-medium text-ink-soft">Échéance : </dt>
                <dd className="inline">
                  {licence.expiresAt === null
                    ? 'aucune'
                    : `${state.kind === 'echue' ? 'échue le' : 'le'} ${dateFr(licence.expiresAt)}`}
                </dd>
              </div>
              {licence.source === 'heritee' && (
                <div>
                  <dt className="inline font-medium text-ink-soft">Origine : </dt>
                  <dd className="inline">
                    installation antérieure à la licence — aucun fichier n’a été importé sur ce poste.
                  </dd>
                </div>
              )}
            </>
          )}
        </dl>
      )}

      <button type="button" onClick={() => void run()} disabled={isImporting} className="btn btn-default">
        <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
        {isImporting ? 'Vérification…' : 'Importer une licence'}
      </button>

      <p className="text-xs text-ink-muted mt-2">
        Pour obtenir ou renouveler une licence : {SUPPORT_EMAIL} ou {SUPPORT_PHONE}.
      </p>

      {importError && (
        <p role="alert" className="text-xs text-danger mt-2 flex items-start gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          {importError}
        </p>
      )}
      {installed && (
        <p role="status" className="text-xs text-ink-muted mt-2 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Licence de {installed} installée.
        </p>
      )}
    </div>
  );
}
