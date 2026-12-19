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

export type LicenceStateKind = 'sous_licence' | 'essai' | 'essai_termine' | 'echue';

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
  now: number;
}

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
 * - une licence prime sur l'essai (acheter pendant l'essai ne doit retirer aucun droit) ;
 * - une licence échue garde SES espaces ouverts, parce qu'il y a des données derrière ;
 * - sans licence, l'essai court depuis la naissance de la base et ouvre tout, parce qu'une
 *   démonstration doit montrer les deux métiers.
 */
export const licenceState = ({ licence, installedAt, now }: LicenceStateInput): LicenceState => {
  if (licence !== null) {
    const expired = licence.expiresAt !== null && now > licence.expiresAt;
    return state(expired ? 'echue' : 'sous_licence', licence, licence.spaces, !expired);
  }

  if (installedAt === null) return state('essai_termine', null, WORKSPACES, false);

  const left = daysLeft(installedAt, now);
  if (left <= 0) return state('essai_termine', null, WORKSPACES, false);
  return state('essai', null, WORKSPACES, true, left);
};
