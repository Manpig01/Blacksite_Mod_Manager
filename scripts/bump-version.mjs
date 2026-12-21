import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const mode = (process.argv[2] || 'patch').toLowerCase();
const allowedModes = new Set(['patch', 'minor', 'major', 'none']);
if (!allowedModes.has(mode)) {
  console.error(`Invalid bump mode "${mode}". Use patch, minor, major, or none.`);
  process.exit(1);
}

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
}

function writeJson(relPath, data) {
  fs.writeFileSync(path.join(rootDir, relPath), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function bumpSemver(version, bumpMode) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) {
    throw new Error(`Expected X.Y.Z semantic version in package.json, got "${version}"`);
  }
  let major = Number(match[1]);
  let minor = Number(match[2]);
  let patch = Number(match[3]);

  if (bumpMode === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (bumpMode === 'minor') {
    minor += 1;
    patch = 0;
  } else if (bumpMode === 'patch') {
    patch += 1;
  }

  return `${major}.${minor}.${patch}`;
}

const pkg = readJson('package.json');
const previousVersion = pkg.version;
const nextVersion = bumpSemver(previousVersion, mode);

if (mode === 'none' || nextVersion === previousVersion) {
  console.log(`VERSION=${nextVersion}`);
  console.log(`PREVIOUS_VERSION=${previousVersion}`);
  console.log('BUMPED=false');
  process.exit(0);
}

const today = new Date().toISOString().slice(0, 10);

// 1. package.json
pkg.version = nextVersion;
writeJson('package.json', pkg);

// 2. package-lock.json (optional)
const lockPath = path.join(rootDir, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  lock.version = nextVersion;
  if (lock.packages && lock.packages['']) {
    lock.packages[''].version = nextVersion;
  }
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
}

// 3. index.html
const indexPath = path.join(rootDir, 'index.html');
const indexHtml = fs.readFileSync(indexPath, 'utf8');
const nextIndexHtml = indexHtml
  .replace(/<title>Blacksite Mod Manager - v[^<]+<\/title>/, `<title>Blacksite Mod Manager - v${nextVersion}</title>`)
  .replace(
    /<meta property="og:title" content="Blacksite Mod Manager - v[^"]+" \/>/,
    `<meta property="og:title" content="Blacksite Mod Manager - v${nextVersion}" />`
  );
fs.writeFileSync(indexPath, nextIndexHtml, 'utf8');

// 4. src/constants/appVersion.ts
const versionTsPath = path.join(rootDir, 'src', 'constants', 'appVersion.ts');
const versionTs = fs.readFileSync(versionTsPath, 'utf8');
const nextVersionTs = versionTs
  .replace(/export const APP_VERSION = '[^']+';/, `export const APP_VERSION = '${nextVersion}';`)
  .replace(/export const APP_BUILD_DATE = '[^']+';/, `export const APP_BUILD_DATE = '${today}';`);
fs.writeFileSync(versionTsPath, nextVersionTs, 'utf8');

// 5. src-tauri/Cargo.toml ([package] version only)
const cargoPath = path.join(rootDir, 'src-tauri', 'Cargo.toml');
const cargoToml = fs.readFileSync(cargoPath, 'utf8');
const nextCargoToml = cargoToml.replace(
  /(\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m,
  `$1"${nextVersion}"`
);
fs.writeFileSync(cargoPath, nextCargoToml, 'utf8');

// 6. src-tauri/tauri.conf.json
const tauriConf = readJson('src-tauri/tauri.conf.json');
tauriConf.version = nextVersion;
if (Array.isArray(tauriConf.app?.windows) && tauriConf.app.windows[0]) {
  tauriConf.app.windows[0].title = `Blacksite Mod Manager - v${nextVersion}`;
}
if (tauriConf.app?.trayIcon) {
  tauriConf.app.trayIcon.tooltip = `Blacksite Mod Manager - v${nextVersion}`;
}
writeJson('src-tauri/tauri.conf.json', tauriConf);

console.log(`VERSION=${nextVersion}`);
console.log(`PREVIOUS_VERSION=${previousVersion}`);
console.log('BUMPED=true');
