// Tests de la licence : format, signature, règles d'émission. Lancer : node --test scripts/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LICENCE_FORMAT,
  LICENCE_KINDS,
  LICENCE_SPACES,
  buildPayload,
  generateKeyPair,
  licenceFileName,
  parseArgs,
  publicKeyOf,
  requirePrivateKey,
  signLicence,
  verifyLicence,
} from './lib/licence.mjs';

const KEYS = generateKeyPair();
const BASE = {
  organisation: 'Amicale X',
  kind: 'organisation',
  posts: 3,
  spaces: ['billetterie'],
  major: 2,
  licenceId: 'abc-123',
  issuedAt: 1_766_016_000_000,
};
const POSTE = { ...BASE, kind: 'poste', posts: null };

/* --- Version majeure couverte (D86) --------------------------------------------------------- */

test('buildPayload refuse une licence qui ne dit pas quelle version majeure elle couvre', () => {
  const { major, ...sansMajeure } = BASE;
  assert.equal(major, 2);
  assert.throws(() => buildPayload(sansMajeure), /version majeure/i);
});

test('buildPayload refuse une version majeure qui n’est pas un entier positif', () => {
  assert.throws(() => buildPayload({ ...BASE, major: 2.5 }), /entier/i);
  assert.throws(() => buildPayload({ ...BASE, major: 0 }), /au moins/i);
  assert.throws(() => buildPayload({ ...BASE, major: '2' }), /entier/i);
});

test('le payload porte la version majeure couverte', () => {
  assert.equal(JSON.parse(buildPayload(BASE)).major, 2);
});

test('la version majeure est SIGNÉE : la gonfler casse la signature', () => {
  // Sans cela, un client ouvrirait la 3.0 en remplaçant un chiffre dans le fichier.
  const deux = signLicence(buildPayload(BASE), KEYS.privateKey);
  const trois = signLicence(buildPayload({ ...BASE, major: 3 }), KEYS.privateKey);

  assert.notEqual(deux.signature, trois.signature);
  assert.throws(() => verifyLicence({ ...deux, payload: trois.payload }, KEYS.publicKey), /signature/i);
});

/* --- Règles d'émission : ce qu'on refuse de signer ------------------------------------------ */

test("buildPayload refuse une organisation vide ou faite d'espaces", () => {
  assert.throws(() => buildPayload({ ...BASE, organisation: '   ' }), /organisation/i);
});

test('buildPayload refuse un espace inconnu', () => {
  assert.throws(() => buildPayload({ ...BASE, spaces: ['buvette'] }), /buvette/);
});

test('buildPayload refuse une licence qui n’ouvre aucun espace', () => {
  assert.throws(() => buildPayload({ ...BASE, spaces: [] }), /au moins un espace/i);
});

test('buildPayload refuse un espace répété', () => {
  assert.throws(() => buildPayload({ ...BASE, spaces: ['billetterie', 'billetterie'] }), /deux fois/i);
});

test('buildPayload refuse une échéance déjà passée', () => {
  const expired = { ...BASE, expiresAt: BASE.issuedAt - 1 };
  assert.throws(() => buildPayload(expired), /échéance/i);
});

test('buildPayload accepte une licence perpétuelle (expiresAt null)', () => {
  const payload = JSON.parse(buildPayload({ ...BASE, expiresAt: null }));
  assert.equal(payload.expiresAt, null);
});

test('buildPayload trie les espaces et rend une chaîne déterministe', () => {
  const a = buildPayload({ ...BASE, spaces: ['billetterie', 'inscriptions'] });
  const b = buildPayload({ ...BASE, spaces: ['inscriptions', 'billetterie'] });
  assert.equal(a, b);
  assert.deepEqual(JSON.parse(a).spaces, ['billetterie', 'inscriptions']);
});

test('LICENCE_SPACES vaut exactement les deux espaces de l’application', () => {
  assert.deepEqual([...LICENCE_SPACES].sort(), ['billetterie', 'inscriptions']);
});

/* --- Les deux types de licence ------------------------------------------------------------- */

test('LICENCE_KINDS vaut exactement les deux types vendus', () => {
  assert.deepEqual([...LICENCE_KINDS].sort(), ['organisation', 'poste']);
});

test('buildPayload refuse un type inconnu', () => {
  assert.throws(() => buildPayload({ ...BASE, kind: 'association' }), /association/);
});

test('une licence organisation doit dire combien de postes elle couvre', () => {
  assert.throws(() => buildPayload({ ...BASE, posts: null }), /combien de postes/i);
  assert.throws(() => buildPayload({ ...BASE, posts: 0 }), /au moins un poste/i);
  assert.throws(() => buildPayload({ ...BASE, posts: 2.5 }), /nombre entier/i);
});

test('une licence poste ne compte pas les postes : elle en vaut un', () => {
  assert.throws(() => buildPayload({ ...POSTE, posts: 3 }), /un seul poste/i);
  assert.equal(JSON.parse(buildPayload(POSTE)).posts, null);
});

test('le type et le nombre de postes entrent dans ce qui est signé', () => {
  const organisation = JSON.parse(buildPayload(BASE));
  assert.equal(organisation.kind, 'organisation');
  assert.equal(organisation.posts, 3);
  assert.equal(JSON.parse(buildPayload(POSTE)).kind, 'poste');
});

test('changer le nombre de postes change la signature', () => {
  const keys = generateKeyPair();
  const file = signLicence(buildPayload(BASE), keys.privateKey);
  const gonfle = { ...file, payload: file.payload.replace('"posts":3', '"posts":9') };
  assert.throws(() => verifyLicence(gonfle, keys.publicKey), /signature/i);
});

/* --- Signature : le seul test qui prouve la chaîne ------------------------------------------- */

test('une licence signée est acceptée, et rend son contenu', () => {
  const file = signLicence(buildPayload(BASE), KEYS.privateKey);
  assert.equal(file.format, LICENCE_FORMAT);
  assert.equal(typeof file.payload, 'string');
  const payload = verifyLicence(file, KEYS.publicKey);
  assert.equal(payload.organisation, 'Amicale X');
  assert.deepEqual(payload.spaces, ['billetterie']);
  assert.equal(payload.kind, 'organisation');
  assert.equal(payload.posts, 3);
});

test('un seul octet changé dans le payload fait refuser la licence', () => {
  const file = signLicence(buildPayload(BASE), KEYS.privateKey);
  const altered = { ...file, payload: file.payload.replace('Amicale X', 'Amicale Y') };
  assert.throws(() => verifyLicence(altered, KEYS.publicKey), /signature/i);
});

test('une licence signée par une autre clé est refusée', () => {
  const file = signLicence(buildPayload(BASE), generateKeyPair().privateKey);
  assert.throws(() => verifyLicence(file, KEYS.publicKey), /signature/i);
});

test('un fichier qui n’est pas une licence est refusé en le disant', () => {
  assert.throws(() => verifyLicence({ format: 'actio.soiree', version: 1 }, KEYS.publicKey), /pas une licence/i);
});

test('une licence d’une version plus récente est refusée en le disant', () => {
  const file = { ...signLicence(buildPayload(BASE), KEYS.privateKey), version: 99 };
  assert.throws(() => verifyLicence(file, KEYS.publicKey), /plus récente/i);
});

test('la clé publique fait 32 octets, prête à être embarquée', () => {
  assert.equal(Buffer.from(KEYS.publicKey, 'base64').length, 32);
  assert.equal(publicKeyOf(KEYS.privateKey), KEYS.publicKey);
});

/* --- Le script : pas de clé, pas de licence -------------------------------------------------- */

test('requirePrivateKey s’arrête si la variable d’environnement manque', () => {
  assert.throws(() => requirePrivateKey({}), /ACTIO_LICENCE_KEY/);
});

test('requirePrivateKey refuse une clé qui n’est pas une clé Ed25519', () => {
  assert.throws(() => requirePrivateKey({ ACTIO_LICENCE_KEY: 'pas-une-cle' }), /ACTIO_LICENCE_KEY/);
});

test('parseArgs lit organisation, espaces, échéance, type et nombre de postes', () => {
  const args = parseArgs(['--org', 'Amicale X', '--spaces', 'billetterie,inscriptions', '--expires', '2027-12-31', '--posts', '3']);
  assert.equal(args.organisation, 'Amicale X');
  assert.deepEqual(args.spaces, ['billetterie', 'inscriptions']);
  assert.equal(new Date(args.expiresAt).getUTCFullYear(), 2027);
  assert.equal(args.kind, 'organisation');
  assert.equal(args.posts, 3);
});

test('parseArgs sans --posts émet une licence de poste', () => {
  const args = parseArgs(['--org', 'A', '--spaces', 'billetterie']);
  assert.equal(args.kind, 'poste');
  assert.equal(args.posts, null);
});

test('parseArgs refuse un nombre de postes illisible', () => {
  assert.throws(() => parseArgs(['--org', 'A', '--spaces', 'billetterie', '--posts', 'trois']), /--posts/);
});

test('parseArgs sans --expires donne une licence perpétuelle', () => {
  assert.equal(parseArgs(['--org', 'A', '--spaces', 'billetterie']).expiresAt, null);
});

test('parseArgs refuse une date d’échéance illisible', () => {
  assert.throws(() => parseArgs(['--org', 'A', '--spaces', 'billetterie', '--expires', '31/12/2027']), /AAAA-MM-JJ/);
});

test('licenceFileName réduit l’organisation à ce qui passe partout', () => {
  assert.equal(licenceFileName('Amicale des Élèves de Dakar'), 'licence_amicale-des-eleves-de-dakar.json');
  assert.equal(licenceFileName('!!!'), 'licence.json');
});
