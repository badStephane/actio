#!/usr/bin/env node
// Garde-fou de cohérence Tauri : échoue si les versions résolues de @tauri-apps/* (npm)
// et des crates tauri* (Cargo) divergent d'un mineur. Tourne avant `npm ci`, en millisecondes.
// Usage : node scripts/check-tauri-versions.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseCargoLock, parseNpmLock, checkTauriVersions } from './lib/tauri-versions.mjs';
import { ciError, ciWarning } from './lib/git.mjs';

const NPM_LOCK = 'package-lock.json';
const CARGO_LOCK = 'src-tauri/Cargo.lock';

const main = () => {
  const npm = parseNpmLock(readFileSync(NPM_LOCK, 'utf8'));
  const cargo = parseCargoLock(readFileSync(CARGO_LOCK, 'utf8'));
  const { errors, warnings } = checkTauriVersions({ npm, cargo });
  warnings.forEach(ciWarning);
  errors.forEach(ciError);
  if (errors.length > 0) return 1;
  console.log(`Versions Tauri cohérentes : @tauri-apps/api ${npm['@tauri-apps/api']} / crate tauri ${cargo.tauri}.`);
  return 0;
};

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  try {
    process.exitCode = main();
  } catch (error) {
    ciError(`check-tauri-versions : ${error.message}`);
    process.exitCode = 1;
  }
}
