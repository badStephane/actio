import type { Licence } from './licence';
import { WORKSPACES, Workspace } from './workspace';

/**
 * L'état de licence du poste : ce que cette installation a le droit d'ouvrir, aujourd'hui.
 *
 * Trois choses à garder en tête avant de lire ce module :
 *
 * 1. **Il est pur.** Il ne lit ni la base ni l'horloge : on lui passe `licence`, `installedAt` et
 *    `now`. C'est ce qui rend l'essai, l'échéance et le recul d'horloge testables sans attendre
 *    trente jours.
 * 2. **« Fermer un espace » et « fermer l'écriture » sont deux choses différentes.** Un espace que
 *    la licence ne nomme pas n'a jamais servi : il n'y a rien derrière, on le ferme entièrement et
 *    on propose de l'acheter. Un essai terminé ou une licence échue, c'est l'inverse : il y a des
 *    inscriptions et des ventes dedans. D71 impose alors que la lecture et l'export restent
 *    ouverts et que seule l'écriture se ferme.
 * 3. **`isWritable` n'est pas encore appliqué.** Le lot C l'expose et l'affiche ; le lot D s'en
 *    sert pour fermer l'écriture, avec le préavis et la grâce qui vont avec.
 */

export const DAY_MS = 86_400_000;

/** Durée de l'essai, décomptée depuis la naissance de la base (`install_identity.created_at`). */
export const TRIAL_DAYS = 30;

export type LicenceStateKind =
  | 'sous_licence'
  | 'essai'
  | 'essai_termine'
  /** La licence couvre une majeure antérieure : « votre licence couvre les 2.x » (D86). */
  | 'version_non_couverte'
  /** Licence datée dont le jour est passé. Rare depuis D86 : prêt, démonstration. */
  | 'echue';

export interface LicenceState {
  kind: LicenceStateKind;
  licence: Licence | null;
  /** Jours entiers restants avant la fin de l'essai ; `0` dès qu'on n'est plus en essai. */
  trialDaysLeft: number;
  /** Les espaces que cet état laisse ouvrir, lecture seule comprise. */
  openSpaces: readonly Workspace[];
  /** Les espaces jamais couverts : rien derrière eux, on y affiche l'offre. */
  closedSpaces: readonly Workspace[];
  /** `false` = l'écriture devra se fermer (lot D). Le lot C se contente de l'exposer. */
  isWritable: boolean;
}

export interface LicenceStateInput {
  licence: Licence | null;
  /** `install_identity.created_at`, en millisecondes. `null` = base abîmée. */
  installedAt: number | null;
  /** La majeure de CE binaire : `2` pour une 2.5.0. */
  appMajor: number;
  /** Déjà passé au cliquet (`ratchet`) : ce module ne lit pas l'horloge. */
  now: number;
}

/**
 * Le cliquet d'horloge (D73) : on ne lit jamais une date antérieure à la plus avancée déjà vue.
 *
 * Une pile CMOS morte ou une date reculée à la main ne doit pas rendre des jours d'essai. Le
 * cliquet ne coûte qu'une comparaison et tient contre le cas courant ; il ne prétend pas tenir
 * contre quelqu'un qui édite sa base, et c'est assumé (H5).
 */
export const ratchet = (now: number, highWater: number): number => Math.max(now, highWater);

export const trialEndsAt = (installedAt: number): number => installedAt + TRIAL_DAYS * DAY_MS;

/**
 * Plafonné à `TRIAL_DAYS` : une horloge reculée ne rallonge pas l'essai (cliquet D73). Le cliquet
 * durable vit dans `licence.clock_high_water` ; ici on empêche seulement l'absurde immédiat.
 */
const daysLeft = (installedAt: number, now: number): number =>
  Math.min(TRIAL_DAYS, Math.ceil((trialEndsAt(installedAt) - now) / DAY_MS));

const closedOf = (open: readonly Workspace[]): readonly Workspace[] =>
  WORKSPACES.filter((space) => !open.includes(space));

const state = (
  kind: LicenceStateKind,
  licence: Licence | null,
  openSpaces: readonly Workspace[],
  isWritable: boolean,
  trialDaysLeft = 0,
): LicenceState => ({ kind, licence, trialDaysLeft, openSpaces, closedSpaces: closedOf(openSpaces), isWritable });

/**
 * L'ordre des questions est la politique :
 *
 * - une licence prime sur l'essai (acheter pendant l'essai ne doit retirer aucun droit, et une
 *   nouvelle majeure ne doit pas rouvrir trente jours gratuits à tout le parc) ;
 * - une licence échue garde SES espaces ouverts, parce qu'il y a des données derrière ;
 * - sans licence, l'essai court depuis la naissance de la base et ouvre tout, parce qu'une
 *   démonstration doit montrer les deux métiers.
 */
export const licenceState = ({ licence, installedAt, appMajor, now }: LicenceStateInput): LicenceState => {
  if (licence !== null) {
    // La majeure d'abord : quand les deux raisons de fermer se présentent, on explique celle que
    // le client peut résoudre, et racheter une licence est plus simple que remonter le temps.
    if (appMajor > licence.major) return state('version_non_couverte', licence, licence.spaces, false);
    const expired = licence.expiresAt !== null && now > licence.expiresAt;
    return state(expired ? 'echue' : 'sous_licence', licence, licence.spaces, !expired);
  }

  if (installedAt === null) return state('essai_termine', null, WORKSPACES, false);

  const left = daysLeft(installedAt, now);
  if (left <= 0) return state('essai_termine', null, WORKSPACES, false);
  return state('essai', null, WORKSPACES, true, left);
};

/**
 * La phrase à afficher quand l'écriture est fermée, et `null` quand elle ne l'est pas.
 *
 * Trois règles de rédaction, parce que c'est la phrase que l'opérateur lira à 2 h du matin :
 *
 * 1. Nommer la cause précise d'abord, pas « licence invalide » : trois causes, trois remèdes.
 *    C'est la première question de quelqu'un dont un bouton vient de refuser.
 * 2. Rassurer tout de suite après, dans la même phrase de lecture : un vendeur doit comprendre en
 *    une seconde que sa clôture de la veille sortira quand même.
 * 3. Finir par le geste à faire, avec l'endroit exact où le faire.
 */
export const writeLockMessage = (state: LicenceState): string | null => {
  const ouvert = 'Vos données restent lisibles, exportables et imprimables.';
  const importer = 'Importez une licence dans Préférences > Licence.';

  switch (state.kind) {
    case 'essai_termine':
      return `L'essai de 30 jours est terminé : la saisie est fermée. ${ouvert} ${importer}`;
    case 'echue':
      return `La licence de ce poste est arrivée à échéance : la saisie est fermée. ${ouvert} ${importer}`;
    case 'version_non_couverte':
      return (
        `Cette version d'Actio n'est pas couverte par votre licence, qui vaut pour les ` +
        `${state.licence?.major ?? '?'}.x : la saisie est fermée. ${ouvert} ${importer}`
      );
    default:
      return null;
  }
};
