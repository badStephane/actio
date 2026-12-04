// Cohérence des versions Tauri entre les deux gestionnaires de paquets.
// Le CLI Tauri refuse de construire si le MINEUR de @tauri-apps/api (npm) ne suit pas celui
// du crate `tauri` (Cargo) ; même règle pour chaque greffon @tauri-apps/plugin-X <-> tauri-plugin-X.
// Aucun outil ne surveille ça : Dependabot ne lit pas Cargo.toml et la porte qualité ne compile
// pas le Rust — seul le build des tags le détecte, trop tard. On compare les versions RÉSOLUES
// (lockfiles), pas les plages déclarées : c'est la résolution qui casse le build.

const NPM_SCOPE = 'node_modules/@tauri-apps/';
// Les binaires de plateforme du CLI (@tauri-apps/cli-linux-x64-gnu...) n'ont pas de pendant Rust.
const PLATFORM_BINARY = /^@tauri-apps\/cli-/;

const CARGO_PACKAGE = /\[\[package\]\]\s*\nname\s*=\s*"([^"]+)"\s*\nversion\s*=\s*"([^"]+)"/g;

export const parseCargoLock = (text) =>
  Object.freeze(Object.fromEntries([...text.matchAll(CARGO_PACKAGE)].map((m) => [m[1], m[2]])));

export const parseNpmLock = (text) => {
  const { packages } = JSON.parse(text);
  const found = Object.entries(packages ?? {})
    .filter(([path]) => path.startsWith(NPM_SCOPE))
    .map(([path, meta]) => [`@tauri-apps/${path.slice(NPM_SCOPE.length)}`, meta.version])
    .filter(([name]) => !PLATFORM_BINARY.test(name));
  return Object.freeze(Object.fromEntries(found));
};

// @tauri-apps/api suit le crate `tauri` ; @tauri-apps/plugin-X suit tauri-plugin-X.
// @tauri-apps/cli a son propre cycle de versions : aucun crate ne lui correspond.
const crateFor = (npmName) => {
  const short = npmName.replace('@tauri-apps/', '');
  if (short === 'api') return 'tauri';
  if (short.startsWith('plugin-')) return `tauri-${short}`;
  return null;
};

const minor = (version) => version.split('.').slice(0, 2).join('.');

export const checkTauriVersions = ({ npm, cargo }) => {
  const errors = [];
  const warnings = [];
  const pairs = Object.entries(npm)
    .map(([npmName, npmVersion]) => ({ npmName, npmVersion, crate: crateFor(npmName) }))
    .filter(({ crate }) => crate !== null);

  if (pairs.length === 0) errors.push('aucun paquet @tauri-apps trouvé dans package-lock.json (format changé ?)');

  for (const { npmName, npmVersion, crate } of pairs) {
    const crateVersion = cargo[crate];
    if (!crateVersion) {
      errors.push(`${npmName} ${npmVersion} est installé côté npm mais le crate ${crate} absent de Cargo.lock : la commande sera injoignable à l'exécution`);
      continue;
    }
    if (minor(npmVersion) !== minor(crateVersion)) {
      errors.push(`${npmName} ${npmVersion} et le crate ${crate} ${crateVersion} divergent d'un mineur : le build des installeurs échouera, monter les deux ensemble`);
      continue;
    }
    if (npmVersion !== crateVersion) {
      warnings.push(`${npmName} ${npmVersion} et le crate ${crate} ${crateVersion} diffèrent d'un correctif (sans effet connu sur le build, à aligner à l'occasion)`);
    }
  }
  return Object.freeze({ errors: Object.freeze(errors), warnings: Object.freeze(warnings) });
};
