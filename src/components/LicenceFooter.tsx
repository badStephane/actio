import { useLicence } from './licenceContext';

/**
 * La ligne de licence, sous le numéro de version dans la barre latérale.
 *
 * Discrète par choix : pendant l'essai l'opérateur doit voir le compte à rebours sans qu'on lui
 * barre l'écran, et une fois sous licence il doit pouvoir vérifier d'un coup d'œil au nom de
 * quelle organisation ce poste tourne — c'est ce qu'on lui demandera au téléphone.
 */
export default function LicenceFooter() {
  const { state, loading, error } = useLicence();
  if (loading || error !== null) return null;

  const days = state.trialDaysLeft;
  const LIBELLES: Record<typeof state.kind, string> = {
    essai: `Essai — ${days} jour${days > 1 ? 's' : ''}`,
    essai_termine: 'Essai terminé',
    echue: 'Licence échue',
    version_non_couverte: `Licence ${state.licence?.major ?? '?'}.x — version non couverte`,
    sous_licence: state.licence?.organisation || 'Sous licence',
  };
  const text = LIBELLES[state.kind];

  // Les sept derniers jours de l'essai, et tout état échu, passent en ambre : il faut agir.
  const urgent = state.kind === 'essai' ? days <= 7 : state.kind !== 'sous_licence';

  return (
    <p className={`text-xs mt-0.5 truncate ${urgent ? 'text-amber-300' : 'text-slate-400'}`} title={text}>
      {text}
    </p>
  );
}
