import { invoke } from '@tauri-apps/api/core';
import { getDb } from './db';
import { DEMO_MODE, demoLicence } from './demo';
import { isWorkspace, Workspace } from './workspace';

/**
 * La licence du poste (table `licence`, une seule ligne — migration 16).
 *
 * Trois règles portent ce module :
 *
 * 1. **`payload` est la vérité.** Les colonnes lisibles ne sont que des copies de confort, pour
 *    afficher sans reparser. La vérification de signature se fait en Rust, sur les octets du
 *    payload tels qu'ils sont arrivés (`src-tauri/src/licence.rs`).
 * 2. **Ce module dit ce que la licence OUVRE, pas ce que l'application AUTORISE.** La politique
 *    — que montre une installation sans licence, à quel moment l'écriture se ferme — appartient
 *    aux écrans (lot C) et n'a rien à faire ici.
 * 3. **Une licence `heritee` n'est pas signée** et ne peut pas l'être : c'est la migration 16 qui
 *    l'a posée dans une base déjà en service (D74). On ne la vérifie donc pas, on la croit —
 *    elle ne vient pas d'un fichier, elle vient de l'historique de cette installation.
 */

export type LicenceSource = 'fichier' | 'heritee';
export type LicenceKind = 'organisation' | 'poste';

export interface Licence {
  source: LicenceSource;
  organisation: string;
  kind: LicenceKind;
  /**
   * Nombre de postes couverts. `null` pour une licence de poste (elle en vaut un) et pour une
   * licence héritée (on ne retro-limite pas un client existant).
   *
   * Ce nombre ne se fait PAS respecter : deux bases hors ligne ne se comptent pas. Il s'affiche,
   * et le dépassement se constate à la consolidation (D81).
   */
  posts: number | null;
  spaces: readonly Workspace[];
  /**
   * La version majeure d'Actio couverte, perpétuellement (D86) : `2` = « les 2.x ».
   *
   * C'est la seule échéance normale depuis que les licences ne sont plus datées. Elle est dans le
   * payload signé, donc elle ne se gonfle pas à la main.
   */
  major: number;
  /** `null` = aucune échéance de calendrier, le cas normal (D86). Réservé au prêt et à la démo. */
  expiresAt: number | null;
  installedAt: number;
}

interface Row {
  source: string;
  organisation: string;
  kind: string;
  posts: number | null;
  spaces: string;
  major: number;
  expires_at: number | null;
  installed_at: number;
}

const isSource = (value: unknown): value is LicenceSource => value === 'fichier' || value === 'heritee';
const isKind = (value: unknown): value is LicenceKind => value === 'organisation' || value === 'poste';

/** `'inscriptions,billetterie'` -> `['inscriptions', 'billetterie']`, l'inconnu écarté. */
export const parseSpaces = (raw: string): readonly Workspace[] =>
  raw
    .split(',')
    .map((part) => part.trim())
    .filter((part): part is Workspace => isWorkspace(part));

/**
 * Lit la ligne et refuse de deviner : une ligne incohérente vaut « pas de licence », pas une
 * licence approximative. Un champ illisible ne doit jamais ouvrir un espace par accident.
 */
const rowToLicence = (row: Row): Licence | null => {
  if (!isSource(row.source) || !isKind(row.kind)) return null;
  const spaces = parseSpaces(typeof row.spaces === 'string' ? row.spaces : '');
  if (spaces.length === 0) return null;
  // `major` est NOT NULL DEFAULT 2 depuis la migration 17 : illisible ici veut dire ligne abîmée,
  // et une ligne abîmée ne vaut pas une licence approximative.
  if (!Number.isInteger(row.major) || row.major < 1) return null;
  return {
    source: row.source,
    organisation: typeof row.organisation === 'string' ? row.organisation : '',
    kind: row.kind,
    posts: Number.isInteger(row.posts) ? row.posts : null,
    spaces,
    major: row.major,
    expiresAt: Number.isInteger(row.expires_at) ? row.expires_at : null,
    installedAt: Number.isInteger(row.installed_at) ? row.installed_at : 0,
  };
};

const SELECT_SQL =
  'SELECT source, organisation, kind, posts, spaces, major, expires_at, installed_at FROM licence WHERE id = 1';

/** `null` = aucune licence. L'appelant doit le dire, pas inventer des droits. */
export const loadLicence = async (): Promise<Licence | null> => {
  if (DEMO_MODE) return demoLicence.current;
  const db = await getDb();
  const rows = await db.select<Row[]>(SELECT_SQL);
  return rows.length === 0 ? null : rowToLicence(rows[0]);
};

/** Ce que cette licence ouvre. Sans licence, rien — la politique appartient aux écrans. */
export const openSpaces = (licence: Licence | null): readonly Workspace[] =>
  licence === null ? [] : licence.spaces;

export const opensSpace = (licence: Licence | null, space: Workspace): boolean =>
  openSpaces(licence).includes(space);

export interface Install {
  installId: string;
  /** Naissance de la base, en millisecondes : c'est de là que court l'essai. */
  createdAt: number;
  /**
   * La date la plus avancée que cette installation ait jamais vue (D73).
   *
   * C'est le cliquet : on lit le temps comme `max(horloge, cette valeur)`, donc reculer la date
   * de la machine ne rend pas des jours d'essai. Elle protège l'essai avant tout, et l'essai
   * court justement quand il n'y a aucune ligne de licence — d'où sa place ici.
   */
  clockHighWater: number;
}

/**
 * Nomme CETTE installation. Elle voyage avec la base : une restauration garde son identité, et
 * garde donc aussi l'âge de son essai — réinstaller ne remet pas le compteur à zéro.
 *
 * `null` = la ligne manque, ce qui n'arrive pas après la migration 16. L'appelant doit traiter ce
 * cas comme une base abîmée, pas comme un essai qui redémarre.
 */
export const loadInstall = async (): Promise<Install | null> => {
  if (DEMO_MODE) return { installId: 'demo', createdAt: Date.now(), clockHighWater: Date.now() };
  const db = await getDb();
  const rows = await db.select<{ install_id: string; created_at: number; clock_high_water: number }[]>(
    'SELECT install_id, created_at, clock_high_water FROM install_identity WHERE id = 1',
  );
  if (rows.length === 0) return null;
  const { install_id: installId, created_at: createdAt, clock_high_water: clockHighWater } = rows[0];
  return {
    installId,
    createdAt: Number.isInteger(createdAt) ? createdAt : 0,
    clockHighWater: Number.isInteger(clockHighWater) ? clockHighWater : 0,
  };
};

/**
 * Avance le cliquet d'horloge, jamais ne le recule (`max`).
 *
 * Appelé à chaque lecture de l'état : une session qui voit passer le temps le note, pour que
 * reculer la date de la machine demain ne rende pas ce qui a été consommé aujourd'hui.
 */
export const bumpClock = async (now: number): Promise<void> => {
  if (DEMO_MODE) return;
  const db = await getDb();
  await db.execute('UPDATE install_identity SET clock_high_water = max(clock_high_water, $1) WHERE id = 1', [now]);
};

interface VerifiedLicence {
  organisation: string;
  kind: string;
  posts: number | null;
  spaces: string[];
  major: number;
  licenceId: string;
  issuedAt: number;
  expiresAt: number | null;
}

const UPSERT_SQL = `INSERT INTO licence (
    id, source, payload, signature, organisation, kind, posts, spaces, major, expires_at,
    installed_at, clock_high_water
  ) VALUES (1, 'fichier', $1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
  ON CONFLICT(id) DO UPDATE SET
    source = 'fichier', payload = excluded.payload, signature = excluded.signature,
    organisation = excluded.organisation, kind = excluded.kind, posts = excluded.posts,
    spaces = excluded.spaces, major = excluded.major, expires_at = excluded.expires_at,
    installed_at = excluded.installed_at,
    clock_high_water = max(licence.clock_high_water, excluded.clock_high_water)`;

/**
 * Vérifie un fichier de licence en Rust, puis l'enregistre. Remplace la licence en place, y
 * compris une licence héritée : importer la sienne vaut mieux que garder celle de la migration.
 *
 * `clock_high_water` ne RECULE jamais (`max`) : c'est le cliquet d'horloge (D73). Une machine
 * dont la date est fausse ne doit pas pouvoir rajeunir ce que l'installation a déjà vu.
 */
export const importLicence = async (fileJson: string): Promise<Licence> => {
  const verified = await invoke<VerifiedLicence>('licence_verify', { fileJson }).catch((error: unknown) => {
    throw new Error(typeof error === 'string' ? error : "Cette licence n'a pas pu être vérifiée.", { cause: error });
  });

  const spaces = verified.spaces.filter((space): space is Workspace => isWorkspace(space));
  if (spaces.length === 0) throw new Error("Cette licence n'ouvre aucun espace connu de cette version d'Actio.");
  if (!isKind(verified.kind)) throw new Error(`Type de licence inconnu de cette version d'Actio : « ${verified.kind} ».`);

  const licence: Licence = {
    source: 'fichier',
    organisation: verified.organisation,
    kind: verified.kind,
    posts: verified.kind === 'poste' ? null : verified.posts,
    spaces,
    major: verified.major,
    expiresAt: verified.expiresAt,
    installedAt: Date.now(),
  };

  if (DEMO_MODE) {
    demoLicence.current = licence;
    return licence;
  }
  const db = await getDb();
  await db.execute(UPSERT_SQL, [
    JSON.stringify(verified),
    '',
    licence.organisation,
    licence.kind,
    licence.posts,
    licence.spaces.join(','),
    licence.major,
    licence.expiresAt,
    licence.installedAt,
  ]);
  return licence;
};
