#!/usr/bin/env node
// Émet une licence Actio signée. Voir docs/squad/09-cadrage-licence.md.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildPayload,
  generateKeyPair,
  licenceFileName,
  parseArgs,
  publicKeyOf,
  requirePrivateKey,
  signLicence,
} from './lib/licence.mjs';

const USAGE = `Usage :
  ACTIO_LICENCE_KEY=<clé privée base64> node scripts/make-licence.mjs \\
    --org "Amicale X" --spaces inscriptions,billetterie \\
    [--posts 3] [--major 2] [--expires AAAA-MM-JJ] [--out <dossier>]

  --posts <n>   Licence d'ORGANISATION couvrant n postes.
                Sans ce drapeau, la licence vaut pour UN SEUL poste.

  --major <n>   Version majeure couverte : « les n.x », perpétuellement (D86).
                Par défaut, la majeure de CE dépôt — celle qu'on distribue aujourd'hui.

  node scripts/make-licence.mjs --keygen     Fabrique une paire de clés (une fois pour toutes)

La clé privée ne vit JAMAIS dans le dépôt. Gardez-la dans un gestionnaire de mots de passe ou un
secret de CI. Sans elle, ce script refuse de signer.`;

/**
 * La majeure qu'on distribue aujourd'hui, lue dans package.json.
 *
 * C'est le défaut parce que c'est la réponse juste dans tous les cas sauf un : vendre d'avance
 * une version pas encore sortie. La deviner à la main, c'est se tromper le jour de la 3.0.
 */
const currentMajor = () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const major = Number(String(version).split('.')[0]);
  if (!Number.isInteger(major)) throw new Error(`Version illisible dans package.json : « ${version} ».`);
  return major;
};

/** Fabrique une paire de clés et dit quoi faire de chaque moitié. */
const keygen = () => {
  const { privateKey, publicKey } = generateKeyPair();
  console.log('Clé PRIVÉE (à garder hors du dépôt, dans ACTIO_LICENCE_KEY) :');
  console.log(privateKey);
  console.log('\nClé PUBLIQUE (à embarquer dans le binaire, côté Rust) :');
  console.log(publicKey);
  console.log('\nLa clé publique ne permet que de vérifier. La privée permet de FABRIQUER des');
  console.log('licences : si elle fuit, il faut une nouvelle version du binaire et réémettre tout.');
  return 0;
};

const emit = (argv, env) => {
  const privateKey = requirePrivateKey(env);
  const { organisation, kind, posts, spaces, expiresAt, major } = parseArgs(argv);
  const couverte = major ?? currentMajor();
  const payload = buildPayload({
    organisation,
    kind,
    posts,
    spaces,
    major: couverte,
    expiresAt,
    licenceId: randomUUID(),
    issuedAt: Date.now(),
  });
  const file = signLicence(payload, privateKey);

  const path = join(argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : '.', licenceFileName(organisation));
  if (existsSync(path)) {
    throw new Error(`${path} existe déjà. Une licence déjà remise ne s'écrase pas : déplacez-la ou changez de dossier.`);
  }
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`, 'utf8');

  // Journal facultatif, hors du dépôt : c'est une liste de clients, elle n'a rien à y faire.
  if (env.ACTIO_LICENCE_LOG) {
    appendFileSync(env.ACTIO_LICENCE_LOG, `${JSON.stringify({ ...JSON.parse(payload), file: path })}\n`, 'utf8');
  }

  const { licenceId } = JSON.parse(payload);
  console.log(`Licence écrite : ${path}`);
  console.log(`  Organisation : ${organisation}`);
  console.log(`  Type         : ${kind === 'poste' ? 'poste (un seul)' : `organisation, ${posts} poste(s)`}`);
  console.log(`  Espaces      : ${spaces.join(', ')}`);
  console.log(`  Couvre       : les ${couverte}.x, perpétuellement`);
  console.log(`  Échéance     : ${expiresAt === null ? 'aucune' : new Date(expiresAt).toISOString().slice(0, 10)}`);
  console.log(`  Identifiant  : ${licenceId}`);
  console.log(`  Vérifiable par la clé publique : ${publicKeyOf(privateKey)}`);
  return 0;
};

export const main = (argv = process.argv.slice(2), env = process.env) => {
  if (argv.includes('--help') || argv.length === 0) {
    console.log(USAGE);
    return argv.length === 0 ? 1 : 0;
  }
  return argv.includes('--keygen') ? keygen() : emit(argv, env);
};

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`make-licence : ${error.message}`);
    process.exitCode = 1;
  }
}
