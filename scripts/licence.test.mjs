// Tests de la licence : format, signature, règles d'émission. Lancer : node --test scripts/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LICENCE_FORMAT,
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
const BASE = { organisation: 'Amicale X', spaces: ['billetterie'], licenceId: 'abc-123', issuedAt: 1_766_016_000_000 };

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

/* --- Signature : le seul test qui prouve la chaîne ------------------------------------------- */

test('une licence signée est acceptée, et rend son contenu', () => {
  const file = signLicence(buildPayload(BASE), KEYS.privateKey);
  assert.equal(file.format, LICENCE_FORMAT);
  assert.equal(typeof file.payload, 'string');
  const payload = verifyLicence(file, KEYS.publicKey);
  assert.equal(payload.organisation, 'Amicale X');
  assert.deepEqual(payload.spaces, ['billetterie']);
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

test('parseArgs lit organisation, espaces et échéance', () => {
  const args = parseArgs(['--org', 'Amicale X', '--spaces', 'billetterie,inscriptions', '--expires', '2027-12-31']);
  assert.equal(args.organisation, 'Amicale X');
  assert.deepEqual(args.spaces, ['billetterie', 'inscriptions']);
  assert.equal(new Date(args.expiresAt).getUTCFullYear(), 2027);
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
