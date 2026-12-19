import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';

/**
 * La licence d'Actio : un fichier JSON signé (D68), vérifiable hors ligne (H1).
 *
 * Deux règles portent ce module, et tout le reste en découle :
 *
 * 1. `payload` voyage et se signe comme une CHAÎNE, jamais comme un objet. Si on signait un objet
 *    pour le resérialiser à la lecture, l'ordre des clés ou un espace suffiraient à casser la
 *    signature d'un client qui a payé (R16). On signe des octets, on vérifie ces mêmes octets.
 * 2. La clé privée ne touche pas le dépôt. Elle arrive par l'environnement au moment de signer,
 *    et le script refuse de démarrer sans elle (D76).
 *
 * La clé publique sort en 32 octets bruts, la forme qu'attend `ed25519-dalek` côté Rust : elle
 * s'embarque dans le binaire, où elle ne permet que de dire oui ou non (D69).
 */

export const LICENCE_FORMAT = 'actio.licence';
export const LICENCE_VERSION = 1;

/** Les deux espaces vendables. Doit rester aligné sur `Workspace` (`src/utils/workspace.ts`). */
export const LICENCE_SPACES = Object.freeze(['inscriptions', 'billetterie']);

/**
 * Les deux façons de vendre (décision utilisateur du 2026-12-18) :
 *
 * - `organisation` : un client, plusieurs caisses. La licence DIT combien de postes elle couvre.
 *   Hors ligne, ce nombre ne se fait pas respecter — trois bases qui ne se voient pas ne peuvent
 *   pas se compter. Il se CONSTATE à la consolidation, le seul moment où les postes se rencontrent.
 * - `poste` : une caisse, une licence. Elle ne se fait pas respecter davantage (D80) : hors ligne,
 *   aucune licence ne peut empêcher sa propre copie. Elle se constate au même endroit, avec une
 *   règle plus simple — vue sur deux installations, elle est dépassée.
 */
export const LICENCE_KINDS = Object.freeze(['organisation', 'poste']);

const MAX_ORGANISATION = 80;

/**
 * La version majeure couverte (D86). Une licence est perpétuelle DANS cette majeure : « votre
 * licence couvre les 2.x ». Pas de date, donc pas d'horloge à croire, pas de préavis, pas de
 * grâce — et une raison de racheter qui tombe quand l'éditeur livre, pas quand le calendrier tourne.
 */
const kindMajor = (major) => {
  if (major === undefined || major === null) {
    throw new Error("La licence doit dire quelle version majeure d'Actio elle couvre (par exemple 2 pour les 2.x).");
  }
  if (!Number.isInteger(major)) throw new Error('La version majeure doit être un nombre entier.');
  if (major < 1) throw new Error('La version majeure doit valoir au moins 1.');
  return major;
};
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const END_OF_DAY_MS = 24 * 60 * 60 * 1000 - 1;
const KEY_ENV = 'ACTIO_LICENCE_KEY';

const toBase64 = (base64url) => Buffer.from(base64url, 'base64url').toString('base64');
const toBase64Url = (base64) => Buffer.from(base64, 'base64').toString('base64url');

/** Paire de clés neuve. La privée (PKCS8, base64) tient sur une ligne : elle va en variable d'env. */
export const generateKeyPair = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privateKey: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    publicKey: toBase64(publicKey.export({ format: 'jwk' }).x),
  };
};

const privateKeyObject = (base64Pkcs8) =>
  createPrivateKey({ key: Buffer.from(base64Pkcs8, 'base64'), format: 'der', type: 'pkcs8' });

const publicKeyObject = (base64Raw) =>
  createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: toBase64Url(base64Raw) }, format: 'jwk' });

/** La clé publique qui correspond à une clé privée : ce qu'on embarque dans le binaire. */
export const publicKeyOf = (base64Pkcs8) =>
  toBase64(createPublicKey(privateKeyObject(base64Pkcs8)).export({ format: 'jwk' }).x);

/** Le nombre de postes : obligatoire pour une organisation, interdit pour un poste. */
const kindPosts = (kind, posts) => {
  if (kind === 'poste') {
    if (posts !== null) throw new Error("Une licence de poste vaut pour un seul poste : ne lui donnez pas de nombre.");
    return null;
  }
  if (posts === null) throw new Error("Une licence d'organisation doit dire combien de postes elle couvre.");
  if (!Number.isInteger(posts)) throw new Error('Le nombre de postes doit être un nombre entier.');
  if (posts < 1) throw new Error('Une licence doit couvrir au moins un poste.');
  return posts;
};

/**
 * Les règles d'émission. Une licence mal signée se remarque chez le client ; une licence mal
 * remplie se remarque au milieu d'une soirée, ce qui est pire.
 *
 * @param {{organisation: string, kind: string, posts?: number | null, spaces: readonly string[],
 *          major: number, licenceId: string, issuedAt: number, expiresAt?: number | null}} input
 * @returns {string} le payload canonique, prêt à signer
 */
export const buildPayload = (input) => {
  const organisation = String(input.organisation ?? '').trim();
  if (organisation.length === 0) throw new Error("L'organisation est obligatoire : une licence anonyme ne s'affiche nulle part.");
  if (organisation.length > MAX_ORGANISATION) {
    throw new Error(`L'organisation dépasse ${MAX_ORGANISATION} caractères et ne tiendra pas à l'écran.`);
  }

  const kind = input.kind;
  if (!LICENCE_KINDS.includes(kind)) {
    throw new Error(`Type de licence inconnu : « ${kind} ». Attendu : ${LICENCE_KINDS.join(' ou ')}.`);
  }

  const posts = kindPosts(kind, input.posts ?? null);

  const spaces = [...(input.spaces ?? [])];
  if (spaces.length === 0) throw new Error("Une licence doit ouvrir au moins un espace, sinon elle n'ouvre rien.");
  for (const space of spaces) {
    if (!LICENCE_SPACES.includes(space)) {
      throw new Error(`Espace inconnu : « ${space} ». Attendu : ${LICENCE_SPACES.join(', ')}.`);
    }
    if (spaces.indexOf(space) !== spaces.lastIndexOf(space)) {
      throw new Error(`L'espace « ${space} » est listé deux fois.`);
    }
  }

  const major = kindMajor(input.major);

  const licenceId = String(input.licenceId ?? '').trim();
  if (licenceId.length === 0) throw new Error("La licence doit porter un identifiant, pour qu'on sache laquelle on a émise.");

  const issuedAt = input.issuedAt;
  if (!Number.isInteger(issuedAt)) throw new Error("La date d'émission doit être un horodatage en millisecondes.");

  const expiresAt = input.expiresAt ?? null;
  if (expiresAt !== null) {
    if (!Number.isInteger(expiresAt)) throw new Error("L'échéance doit être un horodatage en millisecondes, ou nulle.");
    if (expiresAt <= issuedAt) throw new Error("L'échéance est déjà passée à l'émission : cette licence naîtrait morte.");
  }

  // Ordre des clés figé : c'est cette chaîne-là qui est signée, pas l'objet qui la produit.
  return JSON.stringify({
    organisation,
    kind,
    posts,
    spaces: [...spaces].sort(),
    major,
    licenceId,
    issuedAt,
    expiresAt,
  });
};

/** @returns {{format: string, version: number, payload: string, signature: string}} */
export const signLicence = (payload, base64Pkcs8) => ({
  format: LICENCE_FORMAT,
  version: LICENCE_VERSION,
  payload,
  signature: sign(null, Buffer.from(payload, 'utf8'), privateKeyObject(base64Pkcs8)).toString('base64'),
});

/**
 * Vérifie structure et signature, et rend le contenu. Le refus NOMME sa cause : « licence
 * invalide » tout court est un appel au support garanti.
 *
 * Ne juge PAS l'échéance : c'est l'affaire de l'application, qui seule connaît la date du jour
 * et le cliquet d'horloge (D73).
 */
export const verifyLicence = (file, base64PublicKey) => {
  if (!file || typeof file !== 'object' || file.format !== LICENCE_FORMAT) {
    throw new Error("Ce fichier n'est pas une licence Actio.");
  }
  if (!Number.isInteger(file.version) || file.version > LICENCE_VERSION) {
    throw new Error("Cette licence vient d'une version plus récente d'Actio. Mettez ce poste à jour.");
  }
  if (typeof file.payload !== 'string' || typeof file.signature !== 'string') {
    throw new Error('Cette licence est incomplète : il lui manque son contenu ou sa signature.');
  }

  const data = Buffer.from(file.payload, 'utf8');
  const signature = Buffer.from(file.signature, 'base64');
  if (signature.length !== 64 || !verify(null, data, publicKeyObject(base64PublicKey), signature)) {
    throw new Error("La signature de cette licence est invalide : elle n'a pas été émise pour Actio, ou elle a été modifiée.");
  }

  try {
    return JSON.parse(file.payload);
  } catch {
    throw new Error('Cette licence est signée mais illisible : son contenu n’est pas du JSON.');
  }
};

/** La clé privée, ou rien. Pas de valeur par défaut : un secret absent est une erreur, pas un cas. */
export const requirePrivateKey = (env) => {
  const key = env[KEY_ENV];
  if (!key) {
    throw new Error(`${KEY_ENV} n'est pas définie. Aucune licence ne sera signée sans la clé privée.`);
  }
  try {
    privateKeyObject(key);
  } catch {
    throw new Error(`${KEY_ENV} n'est pas une clé privée Ed25519 en base64 (PKCS8).`);
  }
  return key;
};

const flag = (argv, name) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && at + 1 < argv.length ? argv[at + 1] : null;
};

/** @returns {{organisation: string, kind: string, posts: number | null, spaces: string[], expiresAt: number | null}} */
export const parseArgs = (argv) => {
  const expires = flag(argv, 'expires');
  if (expires !== null && !DATE_FORMAT.test(expires)) {
    throw new Error(`Échéance illisible : « ${expires} ». Attendu : AAAA-MM-JJ.`);
  }
  const day = expires === null ? null : Date.parse(`${expires}T00:00:00Z`);
  if (day !== null && Number.isNaN(day)) {
    throw new Error(`Échéance illisible : « ${expires} ». Attendu : AAAA-MM-JJ.`);
  }
  const majorBrut = flag(argv, 'major');
  if (majorBrut !== null && !/^\d+$/.test(majorBrut)) {
    throw new Error(`--major attend un nombre entier, pas « ${majorBrut} ».`);
  }

  const postsBrut = flag(argv, 'posts');
  if (postsBrut !== null && !/^\d+$/.test(postsBrut)) {
    throw new Error(`--posts attend un nombre entier, pas « ${postsBrut} ».`);
  }

  return {
    // Pas de --posts : c'est une licence de poste. Le cas le plus simple est le défaut.
    kind: postsBrut === null ? 'poste' : 'organisation',
    posts: postsBrut === null ? null : Number(postsBrut),
    organisation: flag(argv, 'org') ?? '',
    // `null` = non précisé : l'appelant y met la majeure de la version qu'il distribue.
    major: majorBrut === null ? null : Number(majorBrut),
    // La licence vaut jusqu'au bout du jour nommé : « --expires 2027-12-31 » couvre le 31.
    expiresAt: day === null ? null : day + END_OF_DAY_MS,
    spaces: (flag(argv, 'spaces') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  };
};

/** Nom de fichier proposé, même découpage que `soireeFileName` : ce qui passe partout. */
export const licenceFileName = (organisation) => {
  const slug = organisation
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 40);
  return slug.length > 0 ? `licence_${slug}.json` : 'licence.json';
};
