/*
 * Garde de la page d'émission (`tools/licence/index.html`).
 *
 * La page porte sa PROPRE copie des règles, parce qu'elle doit s'ouvrir d'un double-clic : un
 * fichier `file://` ne peut pas importer un module voisin, les navigateurs le refusent. La copie
 * est le prix de « pas de ligne de commande » — ce test est ce qui l'empêche de dériver.
 *
 * Il vérifie trois choses, et la première est une question de sécurité :
 * - la page ne parle à personne et ne retient rien (pas de réseau, pas de stockage) ;
 * - ses règles d'émission refusent exactement ce que refuse `scripts/lib/licence.mjs` ;
 * - une licence signée PAR LA PAGE est acceptée par le module Node — lequel est déjà prouvé
 *   contre le vérificateur Rust. La chaîne tient donc de bout en bout.
 *
 * Lancer : node --test scripts/*.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as node from './lib/licence.mjs';

const PAGE = 'tools/licence/index.html';
const html = readFileSync(PAGE, 'utf8');

const BEGIN = '/* --- RÈGLES PARTAGÉES (début) --- */';
const END = '/* --- RÈGLES PARTAGÉES (fin) --- */';

/** Extrait le bloc sans DOM de la page et l'importe comme un module. */
const loadPageRules = async () => {
  const from = html.indexOf(BEGIN);
  const to = html.indexOf(END);
  assert.ok(from >= 0 && to > from, `${PAGE} doit délimiter ses règles par ${BEGIN} … ${END}`);
  const source = html.slice(from + BEGIN.length, to);
  const dir = mkdtempSync(join(tmpdir(), 'actio-licence-page-'));
  const file = join(dir, 'rules.mjs');
  writeFileSync(
    file,
    `${source}\nexport { LICENCE_FORMAT, LICENCE_VERSION, LICENCE_SPACES, LICENCE_KINDS, buildPayload, licenceFileName, generateKeyPair, publicKeyOf, signLicence, verifyLicence };\n`,
    'utf8',
  );
  return import(pathToFileURL(file).href);
};

const page = await loadPageRules();
const BASE = {
  organisation: 'Amicale X',
  kind: 'organisation',
  posts: 3,
  spaces: ['billetterie'],
  major: 2,
  licenceId: 'abc-123',
  issuedAt: 1_766_016_000_000,
};

/* --- La page ne parle à personne et ne retient rien --------------------------------------- */

test("la page n'appelle aucun réseau", () => {
  for (const forbidden of ['fetch(', 'XMLHttpRequest', 'importScripts', '<script src', 'href="http', 'src="http']) {
    assert.equal(html.includes(forbidden), false, `${PAGE} contient « ${forbidden} » : elle doit rester hors ligne`);
  }
});

test('la page ne conserve jamais la clé privée', () => {
  for (const forbidden of ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie']) {
    assert.equal(html.includes(forbidden), false, `${PAGE} utilise ${forbidden} : la clé privée ne se stocke pas`);
  }
});

test('la page dit ce qu’elle est et met en garde contre la clé privée', () => {
  assert.match(html, /jamais/i);
  assert.match(html, /clé privée/i);
});

/* --- Les mêmes règles que le script, au même octet ----------------------------------------- */

test('la page et le module produisent le MÊME payload, octet pour octet', () => {
  const input = { ...BASE, spaces: ['inscriptions', 'billetterie'], expiresAt: 1_830_297_599_999 };
  assert.equal(page.buildPayload(input), node.buildPayload(input));
});

test('la page connaît exactement les mêmes espaces et les mêmes types que le module', () => {
  assert.deepEqual([...page.LICENCE_SPACES].sort(), [...node.LICENCE_SPACES].sort());
  assert.deepEqual([...page.LICENCE_KINDS].sort(), [...node.LICENCE_KINDS].sort());
  assert.equal(page.LICENCE_FORMAT, node.LICENCE_FORMAT);
  assert.equal(page.LICENCE_VERSION, node.LICENCE_VERSION);
});

test('la page refuse exactement ce que le module refuse', () => {
  const refused = [
    { ...BASE, organisation: '   ' },
    { ...BASE, spaces: ['buvette'] },
    { ...BASE, spaces: [] },
    { ...BASE, spaces: ['billetterie', 'billetterie'] },
    { ...BASE, expiresAt: BASE.issuedAt - 1 },
    { ...BASE, licenceId: '' },
    { ...BASE, kind: 'association' },
    { ...BASE, posts: null },
    { ...BASE, posts: 0 },
    { ...BASE, posts: 2.5 },
    { ...BASE, kind: 'poste' },
  ];
  for (const input of refused) {
    assert.throws(() => page.buildPayload(input), `la page accepte ${JSON.stringify(input)}`);
    assert.throws(() => node.buildPayload(input), `le module accepte ${JSON.stringify(input)}`);
  }
});

test('la page nomme les fichiers comme le module', () => {
  assert.equal(page.licenceFileName('Amicale des Élèves'), node.licenceFileName('Amicale des Élèves'));
});

/* --- La chaîne entière : la page signe, le module vérifie ---------------------------------- */

test('une licence signée par la page est acceptée par le module Node', async () => {
  const keys = await page.generateKeyPair();
  const file = await page.signLicence(page.buildPayload(BASE), keys.privateKey);
  const payload = node.verifyLicence(file, keys.publicKey);
  assert.equal(payload.organisation, 'Amicale X');
});

test('une licence signée par le script est acceptée par la page', async () => {
  const keys = node.generateKeyPair();
  const file = node.signLicence(node.buildPayload(BASE), keys.privateKey);
  const payload = await page.verifyLicence(file, keys.publicKey);
  assert.equal(payload.organisation, 'Amicale X');
});

test('la page refuse un octet changé, et le dit', async () => {
  const keys = await page.generateKeyPair();
  const file = await page.signLicence(page.buildPayload(BASE), keys.privateKey);
  const altered = { ...file, payload: file.payload.replace('Amicale X', 'Amicale Y') };
  await assert.rejects(() => page.verifyLicence(altered, keys.publicKey), /signature/i);
});

test('la page dérive la même clé publique que le module', async () => {
  const keys = await page.generateKeyPair();
  assert.equal(await page.publicKeyOf(keys.privateKey), keys.publicKey);
  assert.equal(node.publicKeyOf(keys.privateKey), keys.publicKey);
});

/**
 * La page ne peut pas lire package.json : sa valeur par défaut est écrite en dur, donc elle
 * vieillit en silence. Le jour de la 3.0, ce test tombe et force à la reprendre — sinon on
 * émettrait des licences « 2.x » pour un produit qui en est à la 3, et chaque client les
 * découvrirait en lecture seule.
 */
test('la majeure proposée par la page est celle que ce dépôt distribue', () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const attendue = version.split('.')[0];
  const champ = /<input type="number" id="majeure"[^>]*value="(\d+)"/.exec(html);

  assert.ok(champ, 'le champ de version majeure a disparu de la page');
  assert.equal(champ[1], attendue, `la page propose ${champ[1]}.x alors que le dépôt est en ${version}`);
});
