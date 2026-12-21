const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const AdmZip = require('adm-zip');

const {
  validateArchiveEntryPath,
  assertArchiveManifestWithinLimits,
  resolveResourceLimits,
  extractArchive,
  inspectSptDirectory,
  uninstallMod,
  uninstallAllMods,
  routeExtractedModToSpt,
  saveModConfigFile,
  isMutableConfigFile,
  validateDownloadUrl,
  streamDownloadToFile,
  scanInstalledMods,
  assertSafeSptTarget,
  toggleModDisable,
} = require('../electron/modInstaller.cjs');

function makeTempDir(prefix = 'blacksite-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Archive path validation blocks traversal, drive roots, UNC paths, ADS, and symlinks', () => {
  assert.equal(validateArchiveEntryPath('user/mods/MyMod/package.json'), 'user/mods/MyMod/package.json');
  assert.equal(validateArchiveEntryPath('BepInEx\\plugins\\MyPlugin.dll'), 'BepInEx/plugins/MyPlugin.dll');

  assert.throws(() => validateArchiveEntryPath('../outside.txt'), /path traversal/i);
  assert.throws(() => validateArchiveEntryPath('user/mods/../../outside.txt'), /path traversal/i);
  assert.throws(() => validateArchiveEntryPath('user\\mods\\..\\..\\outside.txt'), /path traversal/i);
  assert.throws(() => validateArchiveEntryPath('/etc/passwd'), /absolute or UNC/i);
  assert.throws(() => validateArchiveEntryPath('C:\\Windows\\System32\\cmd.exe'), /drive path or Windows Alternate Data Stream/i);
  assert.throws(() => validateArchiveEntryPath('\\\\evil-server\\share\\payload.dll'), /absolute or UNC/i);
  assert.throws(
    () => validateArchiveEntryPath('BepInEx/plugins/mod.dll:Zone.Identifier'),
    /drive path or Windows Alternate Data Stream/i
  );
  assert.throws(
    () => validateArchiveEntryPath('user/mods/MyMod/link', { isSymlink: true }),
    /symbolic link or reparse point/i
  );
});

test('Archive manifest resource limits reject excessive file counts, size, and compression ratio', () => {
  const defaultLimits = resolveResourceLimits();
  assert.equal(defaultLimits.maxDownloadBytes, 8 * 1024 * 1024 * 1024);
  assert.equal(defaultLimits.maxExtractedBytes, 20 * 1024 * 1024 * 1024);
  assert.equal(defaultLimits.maxFiles, 100000);

  assert.doesNotThrow(() =>
    assertArchiveManifestWithinLimits({ fileCount: 10, totalUncompressedBytes: 1024 }, 512, defaultLimits)
  );

  // Excessive file count
  assert.throws(
    () =>
      assertArchiveManifestWithinLimits(
        { fileCount: 101, totalUncompressedBytes: 2048 },
        1024,
        resolveResourceLimits({ maxFiles: 100 })
      ),
    /exceeds maximum file count limit/i
  );

  // Excessive uncompressed size
  assert.throws(
    () =>
      assertArchiveManifestWithinLimits(
        { fileCount: 1, totalUncompressedBytes: 5000 },
        2000,
        resolveResourceLimits({ maxExtractedBytes: 1000 })
      ),
    /exceeds maximum uncompressed size limit/i
  );

  // Zip bomb ratio (> 10 MB uncompressed and ratio > 200:1)
  assert.throws(
    () =>
      assertArchiveManifestWithinLimits(
        { fileCount: 1, totalUncompressedBytes: 25 * 1024 * 1024 },
        10 * 1024,
        defaultLimits
      ),
    /extreme compression ratio/i
  );
});

test('extractArchive fails closed on malicious zip traversal entry and cleans up staging directory', async (t) => {
  const tmpRoot = makeTempDir('blacksite-zip-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const zipPath = path.join(tmpRoot, 'malicious.zip');
  const extractDest = path.join(tmpRoot, 'staging');
  const outsideTarget = path.join(tmpRoot, 'pwned.txt');

  // Build a zip buffer and patch the raw entry filename to "../pwned.txt" (12 chars)
  // because AdmZip.addFile sanitizes '../' on creation.
  const placeholderName = 'XXXXXXXX.txt'; // 12 bytes, same length as '../pwned.txt'
  const evilName = '../pwned.txt';
  const zip = new AdmZip();
  zip.addFile('user/mods/GoodMod/package.json', Buffer.from('{"name":"good"}'));
  zip.addFile(placeholderName, Buffer.from('escaped'));
  const rawZipBuf = zip.toBuffer();

  // Replace all occurrences of placeholderName in local & central headers with "../pwned.txt"
  let idx = 0;
  while ((idx = rawZipBuf.indexOf(placeholderName, idx, 'utf8')) !== -1) {
    rawZipBuf.write(evilName, idx, evilName.length, 'utf8');
    idx += evilName.length;
  }
  fs.writeFileSync(zipPath, rawZipBuf);

  await assert.rejects(
    () => extractArchive(zipPath, extractDest),
    /Unsafe archive entry/i
  );

  assert.equal(fs.existsSync(outsideTarget), false, 'No file outside staging may be created');
  assert.equal(fs.existsSync(extractDest), false, 'Failed extraction must clean up partial staging output');
});

test('Download validation enforces HTTPS by default, blocks HTTPS->HTTP downgrade, and enforces streaming byte limits', async (t) => {
  assert.doesNotThrow(() => validateDownloadUrl('https://mods.sp-tarkov.com/files/mod.zip'));
  assert.throws(
    () => validateDownloadUrl('http://mods.sp-tarkov.com/files/mod.zip'),
    /Refusing to download over insecure protocol/i
  );
  assert.throws(
    () =>
      validateDownloadUrl('http://cdn.sp-tarkov.com/mod.zip', {
        allowInsecureHttp: true,
        previousUrl: 'https://mods.sp-tarkov.com/download/1',
      }),
    /Blocked insecure redirect downgrade/i
  );
  assert.doesNotThrow(() =>
    validateDownloadUrl('http://127.0.0.1:8080/mod.zip', { allowInsecureHttp: true })
  );
  assert.throws(() => validateDownloadUrl('file:///C:/Windows/win.ini'), /Refusing to download over insecure protocol/i);

  const tmpRoot = makeTempDir('blacksite-dl-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.write(Buffer.alloc(4096, 0x41));
    res.end(Buffer.alloc(4096, 0x42));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const destFile = path.join(tmpRoot, 'partial.zip');

  await assert.rejects(
    () =>
      streamDownloadToFile(`http://127.0.0.1:${port}/oversized.zip`, destFile, null, 0, {
        allowInsecureHttp: true,
        maxDownloadBytes: 2048,
      }),
    /exceeded maximum allowed size/i
  );

  assert.equal(fs.existsSync(destFile), false, 'Partial download file must be unlinked when byte limit is exceeded');
});

test('SPT layout detection distinguishes 3.x, 4.0, 4.1+ and preserves preferred path when ambiguous', async (t) => {
  const tmpRoot = makeTempDir('blacksite-spt-layouts-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  // 1. SPT 3.x layout (Aki.Server.exe -> user/mods)
  const spt3Dir = path.join(tmpRoot, 'spt3');
  fs.mkdirSync(path.join(spt3Dir, 'user', 'mods'), { recursive: true });
  fs.writeFileSync(path.join(spt3Dir, 'Aki.Server.exe'), 'binary');
  const info3 = inspectSptDirectory(spt3Dir);
  assert.equal(info3.serverModPath, 'user/mods');

  // 2. SPT 4.0 layout (SPT/SPT.Server.exe -> SPT/user/mods)
  const spt40Dir = path.join(tmpRoot, 'spt40');
  fs.mkdirSync(path.join(spt40Dir, 'SPT', 'user', 'mods'), { recursive: true });
  fs.writeFileSync(path.join(spt40Dir, 'SPT', 'SPT.Server.exe'), 'binary');
  const info40 = inspectSptDirectory(spt40Dir);
  assert.equal(info40.serverModPath, 'SPT/user/mods');

  // 3. SPT 4.1+ layout (SPT_Runtime/SPT.Server.exe -> SPT_Runtime/user/mods)
  const spt41Dir = path.join(tmpRoot, 'spt41');
  fs.mkdirSync(path.join(spt41Dir, 'SPT_Runtime', 'user', 'mods'), { recursive: true });
  fs.writeFileSync(path.join(spt41Dir, 'SPT_Runtime', 'SPT.Server.exe'), 'binary');
  const info41 = inspectSptDirectory(spt41Dir);
  assert.equal(info41.serverModPath, 'SPT_Runtime/user/mods');

  // 4. Ambiguous layout with duplicate mod folders across SPT/user/mods and SPT_Runtime/user/mods
  const ambigDir = path.join(tmpRoot, 'ambiguous');
  fs.mkdirSync(path.join(ambigDir, 'SPT', 'user', 'mods', 'SharedMod'), { recursive: true });
  fs.mkdirSync(path.join(ambigDir, 'SPT_Runtime', 'user', 'mods', 'SharedMod'), { recursive: true });
  fs.writeFileSync(path.join(ambigDir, 'EscapeFromTarkov.exe'), 'binary');

  const ambigInfo = inspectSptDirectory(ambigDir, { preferredServerModPath: 'SPT/user/mods' });
  assert.equal(ambigInfo.isLayoutAmbiguous, true);
  assert.equal(ambigInfo.serverModPath, 'SPT/user/mods');
  assert.ok(ambigInfo.duplicateMods.some((d) => d.modName === 'SharedMod'));
  assert.ok(ambigInfo.layoutWarning && ambigInfo.layoutWarning.includes('SharedMod'));

  // Verify scanInstalledMods surfaces duplicateLocations
  fs.writeFileSync(
    path.join(ambigDir, 'SPT', 'user', 'mods', 'SharedMod', 'package.json'),
    JSON.stringify({ name: 'SharedMod', version: '1.2.0', author: 'Tester' })
  );
  fs.writeFileSync(
    path.join(ambigDir, 'SPT_Runtime', 'user', 'mods', 'SharedMod', 'package.json'),
    JSON.stringify({ name: 'SharedMod', version: '1.0.0', author: 'Tester' })
  );
  const scanned = await scanInstalledMods({
    sptDirectory: ambigDir,
    preferredServerModPath: 'SPT/user/mods',
  });
  const shared = scanned.find((m) => m.name === 'SharedMod');
  assert.ok(shared, 'Expected SharedMod to be discovered');
  assert.ok(Array.isArray(shared.duplicateLocations) && shared.duplicateLocations.length >= 1);
});

test('VFS deployment copies mutable configs and hardlinks binaries so config edits never corrupt .blacksite_library', async (t) => {
  const tmpRoot = makeTempDir('blacksite-vfs-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const sptDir = path.join(tmpRoot, 'SPT_Install');
  fs.mkdirSync(path.join(sptDir, 'SPT', 'user', 'mods'), { recursive: true });
  fs.mkdirSync(path.join(sptDir, 'BepInEx', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(sptDir, 'SPT', 'SPT.Server.exe'), 'binary');

  const libraryModDir = path.join(sptDir, '.blacksite_library', 'TestHybridMod');
  fs.mkdirSync(path.join(libraryModDir, 'user', 'mods', 'TestHybridMod', 'config'), { recursive: true });
  fs.mkdirSync(path.join(libraryModDir, 'BepInEx', 'plugins', 'TestHybridMod'), { recursive: true });

  const libConfigPath = path.join(libraryModDir, 'user', 'mods', 'TestHybridMod', 'config', 'config.json');
  const libDllPath = path.join(libraryModDir, 'BepInEx', 'plugins', 'TestHybridMod', 'TestHybridMod.dll');

  fs.writeFileSync(libConfigPath, JSON.stringify({ enabled: true, multiplier: 1 }, null, 2));
  fs.writeFileSync(libDllPath, 'IMMUTABLE_BINARY_PAYLOAD');

  assert.equal(isMutableConfigFile(libConfigPath), true);
  assert.equal(isMutableConfigFile(libDllPath), false);

  const routeResult = await routeExtractedModToSpt(
    libraryModDir,
    sptDir,
    'TestHybridMod',
    '4.0.0',
    'balanced',
    null,
    'TestHybridMod',
    'SPT/user/mods'
  );
  assert.equal(routeResult.kind, 'Both');

  const deployedConfigPath = path.join(sptDir, 'SPT', 'user', 'mods', 'TestHybridMod', 'config', 'config.json');
  const deployedDllPath = path.join(sptDir, 'BepInEx', 'plugins', 'TestHybridMod', 'TestHybridMod.dll');

  assert.equal(fs.existsSync(deployedConfigPath), true);
  assert.equal(fs.existsSync(deployedDllPath), true);

  // Mutable config must NOT share inode with library copy
  const libConfigStat = fs.statSync(libConfigPath);
  const deployedConfigStat = fs.statSync(deployedConfigPath);
  assert.equal(libConfigStat.nlink, 1, 'Library config file must not be hardlinked');
  assert.notEqual(libConfigStat.ino, deployedConfigStat.ino, 'Deployed config must have an independent inode');

  // Edit deployed config via saveModConfigFile and verify library copy stays pristine
  const saveRes = await saveModConfigFile({
    sptDirectory: sptDir,
    relativePath: 'SPT/user/mods/TestHybridMod/config/config.json',
    content: JSON.stringify({ enabled: false, multiplier: 99 }, null, 2),
  });
  assert.equal(saveRes.success, true);

  const libraryConfigAfterEdit = JSON.parse(fs.readFileSync(libConfigPath, 'utf8'));
  const deployedConfigAfterEdit = JSON.parse(fs.readFileSync(deployedConfigPath, 'utf8'));
  assert.equal(libraryConfigAfterEdit.multiplier, 1, 'Library source config must remain unchanged');
  assert.equal(deployedConfigAfterEdit.multiplier, 99, 'Deployed config must reflect saved changes');
});

test('uninstallMod and uninstallAllMods clean all server layouts and BepInEx while protecting core SPT files', async (t) => {
  const tmpRoot = makeTempDir('blacksite-uninstall-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const sptDir = path.join(tmpRoot, 'SPT_Game');
  // Core protected paths
  fs.mkdirSync(path.join(sptDir, 'BepInEx', 'plugins', 'spt'), { recursive: true });
  fs.writeFileSync(path.join(sptDir, 'BepInEx', 'plugins', 'spt', 'spt-core.dll'), 'core');
  fs.mkdirSync(path.join(sptDir, 'BepInEx', 'patchers'), { recursive: true });
  fs.writeFileSync(path.join(sptDir, 'BepInEx', 'patchers', 'spt-prepatch.dll'), 'core-patcher');
  fs.writeFileSync(path.join(sptDir, 'EscapeFromTarkov.exe'), 'game');

  // Populate mods across all 3 server layouts + plugins + patchers
  const serverLayouts = ['SPT/user/mods', 'SPT_Runtime/user/mods', 'user/mods'];
  for (const rel of serverLayouts) {
    const modDir = path.join(sptDir, ...rel.split('/'), 'SampleServerMod');
    fs.mkdirSync(modDir, { recursive: true });
    fs.writeFileSync(path.join(modDir, 'package.json'), '{"name":"SampleServerMod"}');
  }
  fs.writeFileSync(path.join(sptDir, 'BepInEx', 'plugins', 'SamplePlugin.dll'), 'plugin');
  fs.writeFileSync(path.join(sptDir, 'BepInEx', 'patchers', 'CustomPatcher.dll'), 'patcher');

  // Test single mod fallback removal across all server layouts
  const singleRes = await uninstallMod({
    sptDirectory: sptDir,
    modName: 'SampleServerMod',
  });
  assert.equal(singleRes.success, true);
  for (const rel of serverLayouts) {
    assert.equal(fs.existsSync(path.join(sptDir, ...rel.split('/'), 'SampleServerMod')), false);
  }

  // Re-add one server mod and test uninstallAllMods
  fs.mkdirSync(path.join(sptDir, 'SPT_Runtime', 'user', 'mods', 'AnotherMod'), { recursive: true });
  const wipeRes = await uninstallAllMods({ sptDirectory: sptDir });
  assert.equal(wipeRes.success, true);
  assert.equal(fs.existsSync(path.join(sptDir, 'SPT_Runtime', 'user', 'mods', 'AnotherMod')), false);
  assert.equal(fs.existsSync(path.join(sptDir, 'BepInEx', 'plugins', 'SamplePlugin.dll')), false);
  assert.equal(fs.existsSync(path.join(sptDir, 'BepInEx', 'patchers', 'CustomPatcher.dll')), false);

  // Core SPT files must still exist
  assert.equal(fs.existsSync(path.join(sptDir, 'BepInEx', 'plugins', 'spt', 'spt-core.dll')), true);
  assert.equal(fs.existsSync(path.join(sptDir, 'BepInEx', 'patchers', 'spt-prepatch.dll')), true);
  assert.equal(fs.existsSync(path.join(sptDir, 'EscapeFromTarkov.exe')), true);
  assert.ok(wipeRes.skippedProtected.length >= 2);
});

test('Version tagging constants remain synchronized with package.json and semantic format', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.version, 'package.json must specify a version');
  assert.match(pkg.version, /^\d+\.\d+\.\d+/, 'version must follow semver format (X.Y.Z)');

  const versionTs = fs.readFileSync(path.join(__dirname, '..', 'src', 'constants', 'appVersion.ts'), 'utf8');
  assert.ok(versionTs.includes(`APP_VERSION = '${pkg.version}'`), 'appVersion.ts must match package.json version');
  assert.ok(versionTs.includes('APP_VERSION_TAG = `v${APP_VERSION}`'), 'appVersion.ts must format standard v-tag');
});

test('assertSafeSptTarget strictly rejects targeting or escaping SPT root directory', () => {
  const fakeSpt = path.join(os.tmpdir(), 'fake-spt');
  // Targeting root itself must throw security violation
  assert.throws(() => assertSafeSptTarget(fakeSpt, fakeSpt), /escapes or targets SPT root directory/i);
  assert.throws(() => assertSafeSptTarget('.', fakeSpt), /escapes or targets SPT root directory/i);
  assert.throws(() => assertSafeSptTarget('', fakeSpt), /targetPath and sptDirectory are required/i);
  assert.throws(() => assertSafeSptTarget('../outside', fakeSpt), /escapes or targets SPT root directory/i);

  // Protected core SPT paths must throw integrity violation
  assert.throws(() => assertSafeSptTarget(path.join(fakeSpt, 'EscapeFromTarkov.exe'), fakeSpt), /Integrity Protection/i);

  // Safe subpath inside user/mods must succeed and return resolved target
  const safePath = path.join(fakeSpt, 'user', 'mods', 'MyMod');
  assert.equal(assertSafeSptTarget(safePath, fakeSpt), path.resolve(safePath));
});

test('toggleModDisable enforces assertSafeSptTarget and safely renames mod folders', async (t) => {
  const tmpRoot = makeTempDir('blacksite-toggle-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const modDir = path.join(tmpRoot, 'user', 'mods', 'TestToggleMod');
  fs.mkdirSync(modDir, { recursive: true });
  fs.writeFileSync(path.join(modDir, 'package.json'), '{"name":"TestToggleMod"}');

  // Disabling mod appends .disabled
  const disRes = await toggleModDisable({
    sptDirectory: tmpRoot,
    serverPath: 'user/mods/TestToggleMod',
    disable: true,
  });
  assert.equal(disRes.serverPath, 'user/mods/TestToggleMod.disabled');
  assert.equal(fs.existsSync(path.join(tmpRoot, 'user', 'mods', 'TestToggleMod.disabled')), true);
  assert.equal(fs.existsSync(modDir), false);

  // Enabling mod removes .disabled
  const enRes = await toggleModDisable({
    sptDirectory: tmpRoot,
    serverPath: 'user/mods/TestToggleMod.disabled',
    disable: false,
  });
  assert.equal(enRes.serverPath, 'user/mods/TestToggleMod');
  assert.equal(fs.existsSync(modDir), true);
  assert.equal(fs.existsSync(path.join(tmpRoot, 'user', 'mods', 'TestToggleMod.disabled')), false);

  // Traversal path outside sptDirectory must be rejected safely
  const escapeRes = await toggleModDisable({
    sptDirectory: tmpRoot,
    serverPath: '../../outside-payload',
    disable: true,
  });
  assert.equal(escapeRes.serverPath, '../../outside-payload');
});

// =========================================================================
// Expanded v2.1.1 Regression Suite
// =========================================================================

const { EventEmitter } = require('node:events');
const vm = require('node:vm');
const ts = require('typescript');
const sptLauncher = require('../electron/sptLauncher.cjs');
const { isAllowedImageUrl, isSpModHost, isPrivateOrLoopbackHost } = require('../electron/securityHelpers.cjs');

function loadTsModule(relPath, customRequireMap = {}) {
  const fullPath = path.join(__dirname, '..', relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (Object.prototype.hasOwnProperty.call(customRequireMap, specifier)) {
      return customRequireMap[specifier];
    }
    if (specifier.startsWith('.')) {
      const resolvedBase = path.resolve(path.dirname(fullPath), specifier);
      for (const ext of ['.ts', '.tsx', '.js', '.cjs']) {
        if (fs.existsSync(resolvedBase + ext)) {
          return loadTsModule(path.relative(path.join(__dirname, '..'), resolvedBase + ext), customRequireMap);
        }
      }
    }
    return require(specifier);
  };
  const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) { ${transpiled.outputText}\n})`, {
    filename: fullPath,
  });
  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

test('stopSptServer returns a real Promise that resolves on exit, deduplicates concurrent calls, and handles exited processes', async (t) => {
  t.after(() => sptLauncher._setActiveProcessForTesting(null));

  // 1. Live mock child process that exits shortly after receiving termination signal
  let terminateCalls = 0;
  let stdinEndCalls = 0;
  const fakeProc = new EventEmitter();
  fakeProc.pid = 999999;
  fakeProc.exitCode = null;
  fakeProc.signalCode = null;
  fakeProc.stdin = {
    destroyed: false,
    end() {
      stdinEndCalls += 1;
      this.destroyed = true;
    },
  };
  const scheduleExit = () => {
    setTimeout(() => {
      if (fakeProc.exitCode === null) {
        fakeProc.exitCode = 0;
        fakeProc.emit('exit', 0, null);
      }
    }, 30);
  };
  fakeProc.kill = () => {
    terminateCalls += 1;
    scheduleExit();
    return true;
  };
  const mockExecFile = (_cmd, _args, _opts, cb) => {
    terminateCalls += 1;
    scheduleExit();
    if (typeof cb === 'function') cb(null, '', '');
  };

  sptLauncher._setActiveProcessForTesting(fakeProc, mockExecFile);

  const p1 = sptLauncher.stopSptServer(null, 500);
  const p2 = sptLauncher.stopSptServer(null, 500);
  assert.ok(p1 instanceof Promise, 'stopSptServer must return a Promise');

  const [res1, res2] = await Promise.all([p1, p2]);
  assert.equal(res1.success, true);
  assert.equal(res2.success, true);
  assert.equal(stdinEndCalls, 1, 'Concurrent stopSptServer calls must close stdin only once');
  assert.equal(terminateCalls, 1, 'Concurrent stopSptServer calls must deduplicate and only terminate once');
  assert.equal(sptLauncher.getSptStatus().isRunning, false);

  // 2. Already-exited process resolves immediately without hanging
  const exitedProc = new EventEmitter();
  exitedProc.pid = 999998;
  exitedProc.exitCode = 0;
  exitedProc.signalCode = null;
  exitedProc.kill = () => false;

  sptLauncher._setActiveProcessForTesting(exitedProc, mockExecFile);
  const resExited = await sptLauncher.stopSptServer(null, 500);
  assert.equal(resExited.success, true);
  assert.equal(sptLauncher.getSptStatus().isRunning, false);
});

test('streamDownloadToFile rejects cleanly on premature HTTP disconnect without ReferenceError and cleans partial file', async (t) => {
  const tmpRoot = makeTempDir('blacksite-trunc-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const server = http.createServer((req, res) => {
    // Advertise 50KB but abruptly destroy socket after 1KB
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': '51200',
    });
    res.write(Buffer.alloc(1024, 0x55));
    setTimeout(() => {
      res.socket?.destroy();
    }, 20);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const destFile = path.join(tmpRoot, 'truncated.zip');

  let caughtErr = null;
  try {
    await streamDownloadToFile(`http://127.0.0.1:${port}/truncated.zip`, destFile, null, 0, {
      allowInsecureHttp: true,
    });
  } catch (err) {
    caughtErr = err;
  }

  assert.ok(caughtErr, 'Truncated download must reject');
  assert.notEqual(caughtErr.name, 'ReferenceError', 'Must never crash with ReferenceError');
  assert.ok(
    caughtErr.code === 'ERR_STREAM_TRUNCATED' ||
      /truncated|premature|aborted|closed|terminated/i.test(caughtErr.message),
    `Expected truncation/disconnect error, got: ${caughtErr.code} / ${caughtErr.message}`
  );
  assert.equal(fs.existsSync(destFile), false, 'Truncated partial file must be cleaned up');
});

test('streamDownloadToFile aborts cleanly with ERR_DOWNLOAD_ABORTED when AbortSignal fires', async (t) => {
  const tmpRoot = makeTempDir('blacksite-abort-');
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': '1048576',
    });
    const timer = setInterval(() => {
      if (!res.destroyed) {
        res.write(Buffer.alloc(4096, 0x41));
      }
    }, 25);
    req.on('close', () => clearInterval(timer));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const destFile = path.join(tmpRoot, 'aborted.zip');
  const controller = new AbortController();

  setTimeout(() => controller.abort(), 60);

  let caughtErr = null;
  try {
    await streamDownloadToFile(`http://127.0.0.1:${port}/slow.zip`, destFile, null, 0, {
      allowInsecureHttp: true,
      signal: controller.signal,
    });
  } catch (err) {
    caughtErr = err;
  }

  assert.ok(caughtErr, 'Aborted download must reject');
  assert.equal(caughtErr.code, 'ERR_DOWNLOAD_ABORTED');
  assert.equal(fs.existsSync(destFile), false, 'Aborted partial download must be cleaned up');
});

test('URL and host allowlist helpers block loopback, private, metadata, HTTP, and spoofed hosts', () => {
  assert.equal(isAllowedImageUrl('https://files.sp-mod.com/mods/123.png'), true);
  assert.equal(isAllowedImageUrl('https://sp-mod.com/images/banner.webp'), true);
  assert.equal(isAllowedImageUrl('https://raw.githubusercontent.com/Manpig01/Blacksite_Mod_Manager/main/public/emblem.png'), true);
  assert.equal(isAllowedImageUrl('https://hub.sp-tarkov.com/thumb.png'), true);

  // Blocked hosts and protocols
  assert.equal(isAllowedImageUrl('http://files.sp-mod.com/mods/123.png'), false);
  assert.equal(isAllowedImageUrl('https://127.0.0.1/secret.png'), false);
  assert.equal(isAllowedImageUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedImageUrl('https://10.0.0.1/internal.png'), false);
  assert.equal(isAllowedImageUrl('https://192.168.1.1/router.png'), false);
  assert.equal(isAllowedImageUrl('https://localhost:6969/api'), false);
  assert.equal(isAllowedImageUrl('https://evil.com/?ref=sp-mod.com'), false);
  assert.equal(isAllowedImageUrl('https://sp-mod.com.evil.org/phish.png'), false);
  assert.equal(isAllowedImageUrl('file:///C:/Windows/win.ini'), false);

  assert.equal(isSpModHost('https://sp-mod.com/api/v0/mods'), true);
  assert.equal(isSpModHost('https://files.sp-mod.com/a.zip'), true);
  assert.equal(isSpModHost('https://evil.com/sp-mod.com'), false);
  assert.equal(isSpModHost('https://not-sp-mod.com/a.zip'), false);
  assert.equal(isPrivateOrLoopbackHost('172.16.0.5'), true);
  assert.equal(isPrivateOrLoopbackHost('fd00::1'), true);
  assert.equal(isPrivateOrLoopbackHost('files.sp-mod.com'), false);
});

test('Topological load order places prerequisites before consumers and avoids subfolder DLL false collisions', () => {
  const { conflictResolver } = loadTsModule('src/services/conflictResolver.ts');

  const mods = [
    {
      id: 'mod-consumer',
      name: 'Consumer Mod',
      version: '1.0.0',
      author: 'Tester',
      kind: 'Client',
      installDate: '2026-12-10',
      clientPath: 'BepInEx/plugins/SubA/Shared.dll',
      isDisabled: false,
      dependencies: ['mod-core'],
      configFiles: [],
    },
    {
      id: 'mod-core',
      name: 'Core Prerequisite',
      version: '2.0.0',
      author: 'Tester',
      kind: 'Client',
      installDate: '2026-12-10',
      clientPath: 'BepInEx/plugins/Shared.dll',
      isDisabled: false,
      dependencies: [],
      configFiles: [],
    },
  ];

  const report = conflictResolver.analyzeLoadout(mods, []);
  assert.equal(report.hasCycle, false);
  const coreIdx = report.topologicalLoadOrder.indexOf('mod-core');
  const consumerIdx = report.topologicalLoadOrder.indexOf('mod-consumer');
  assert.ok(coreIdx >= 0 && consumerIdx >= 0, 'Both mods must appear in topologicalLoadOrder');
  assert.ok(coreIdx < consumerIdx, `Prerequisite mod-core (${coreIdx}) must load before mod-consumer (${consumerIdx})`);

  // Subfolder path BepInEx/plugins/SubA/Shared.dll must NOT falsely collide with BepInEx/plugins/Shared.dll
  const binaryCollisions = report.collisions.filter((c) => c.type === 'CRITICAL_BINARY');
  assert.equal(binaryCollisions.length, 0, 'Distinct BepInEx plugin subpaths must not trigger false DLL collision');
});

test('Version utilities enforce strict 3-part SPT matching and accurate semver ordering', () => {
  const { isSptVersionCompatible, compareVersionsDesc } = loadTsModule('src/utils/versionUtils.ts');

  assert.equal(isSptVersionCompatible('4.1.0', '4.1.6'), false, 'Exact 4.1.0 constraint must not match 4.1.6');
  assert.equal(isSptVersionCompatible('4.1.6', '4.1.6'), true);
  assert.equal(isSptVersionCompatible('~4.1.0', '4.1.6'), true);
  assert.equal(isSptVersionCompatible('^4.0.0', '4.1.6'), true);
  assert.equal(isSptVersionCompatible('3.11.4', '4.1.6'), false);

  // compareVersionsDesc: negative when first is newer than second
  assert.ok(compareVersionsDesc('2.1.1', '2.1.0') < 0, '2.1.1 should sort before 2.1.0');
  assert.ok(compareVersionsDesc('2.1.0', '2.1.1') > 0, '2.1.0 should sort after 2.1.1 (no downgrade)');
  assert.equal(compareVersionsDesc('1.10.0', '1.2.0') < 0, true, '1.10.0 must be newer than 1.2.0');
});

test('Safe HTML description sanitizer strips scripts, iframes, event handlers, and unsafe URLs', () => {
  const { sanitizeHtmlToPlainText, isSafeHttpUrl } = loadTsModule('src/utils/safeHtmlRenderer.tsx', {
    react: {
      useMemo: (fn) => fn(),
      createElement: () => null,
      Fragment: Symbol('Fragment'),
    },
  });

  const malicious = '<p>Hello <strong>World</strong></p><script>alert(1)</script><iframe src="https://evil.com"></iframe><img src=x onerror="steal()">';
  const cleaned = sanitizeHtmlToPlainText(malicious);
  assert.ok(cleaned.includes('Hello World'));
  assert.equal(cleaned.includes('alert(1)'), false);
  assert.equal(cleaned.includes('<script'), false);
  assert.equal(cleaned.includes('<iframe'), false);
  assert.equal(cleaned.includes('onerror'), false);

  assert.equal(isSafeHttpUrl('https://sp-mod.com/mod/1'), 'https://sp-mod.com/mod/1');
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), null);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
});

test('Version metadata stays aligned across manifests and legacy Electron runtime is retired', () => {
  const root = path.join(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const releaseYml = fs.readFileSync(path.join(root, '.github', 'workflows', 'tauri-release.yml'), 'utf8');

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json version must be valid X.Y.Z semver');
  assert.ok(indexHtml.includes(`<title>Blacksite Mod Manager - v${pkg.version}</title>`));
  assert.ok(indexHtml.includes(`content="Blacksite Mod Manager - v${pkg.version}"`));
  assert.ok(fs.existsSync(path.join(root, 'scripts', 'bump-version.mjs')), 'scripts/bump-version.mjs must exist');
  assert.ok(releaseYml.includes('scripts/bump-version.mjs'), 'tauri-release.yml must auto-bump version');
  assert.ok(releaseYml.includes('[skip ci]'), 'tauri-release.yml must guard against release commit loops');

  // Legacy Electron runtime, dependencies, scripts, builder config, and workflows are retired
  assert.equal(pkg.main, undefined, 'package.json must not declare Electron main entry');
  assert.equal(pkg.build, undefined, 'package.json must not contain electron-builder config');
  assert.equal(pkg.devDependencies?.electron, undefined, 'electron devDependency must be removed');
  assert.equal(pkg.devDependencies?.['electron-builder'], undefined, 'electron-builder devDependency must be removed');
  assert.equal(fs.existsSync(path.join(root, 'electron', 'main.cjs')), false, 'electron/main.cjs must be removed');
  assert.equal(fs.existsSync(path.join(root, 'electron', 'preload.cjs')), false, 'electron/preload.cjs must be removed');
  assert.equal(fs.existsSync(path.join(root, '.github', 'workflows', 'build.yml')), false, 'legacy build.yml must be removed');
  assert.equal(fs.existsSync(path.join(root, '.github', 'workflows', 'release.yml')), false, 'legacy release.yml must be removed');
});

test('Tauri v2 Rust backend maintains version sync, full IPC command parity, and security invariants', () => {
  const root = path.join(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
  const tauriConf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const capabilities = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
  const rustLib = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const rustArchive = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'archive.rs'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(root, 'src', 'services', 'desktopBridgeService.ts'), 'utf8');
  const tauriCi = fs.readFileSync(path.join(root, '.github', 'workflows', 'tauri-ci.yml'), 'utf8');
  const tauriRelease = fs.readFileSync(path.join(root, '.github', 'workflows', 'tauri-release.yml'), 'utf8');

  // Version sync across Cargo.toml, tauri.conf.json, and package.json
  assert.ok(cargoToml.includes(`version = "${pkg.version}"`), 'Cargo.toml version must match package.json');
  assert.equal(tauriConf.version, pkg.version, 'tauri.conf.json version must match package.json');
  assert.equal(tauriConf.app.windows[0].title, `Blacksite Mod Manager - v${pkg.version}`);
  assert.deepEqual(capabilities.windows, ['main'], 'Capabilities must be scoped strictly to main window');

  // Every invoke('<cmd>') in desktopBridgeService.ts must be registered in lib.rs generate_handler!
  const invokedCommands = new Set();
  for (const match of bridgeSrc.matchAll(/invoke(?:<[^>]+>)?\(\s*'([a-z0-9_]+)'/g)) {
    invokedCommands.add(match[1]);
  }
  assert.ok(invokedCommands.size >= 24, `Expected >=24 Tauri commands in bridge, found ${invokedCommands.size}`);
  for (const cmd of invokedCommands) {
    assert.ok(
      rustLib.includes(`async fn ${cmd}(`) || rustLib.includes(`fn ${cmd}(`),
      `Rust lib.rs must implement command "${cmd}"`
    );
    assert.ok(
      rustLib.includes(`${cmd},`),
      `Rust lib.rs generate_handler! must register command "${cmd}"`
    );
  }

  // Security invariant: archive.rs must never pass -spf to 7za
  assert.equal(rustArchive.includes('"-spf"'), false, 'Rust 7za extractor must never pass -spf');

  // Rust CI & Release workflows must enforce clippy and cargo test
  assert.ok(tauriCi.includes('cargo clippy'));
  assert.ok(tauriCi.includes('cargo test'));
  assert.ok(tauriRelease.includes('cargo test'));

  // Native Tauri v2 drag-and-drop listener & system tray config invariants
  assert.ok(cargoToml.includes('"tray-icon"'), 'Cargo.toml must enable tray-icon feature');
  assert.ok(cargoToml.includes('"http2"'), 'Cargo.toml must enable http2 feature for reqwest');
  assert.equal(tauriConf.app.trayIcon?.id, 'blacksite-tray', 'tauri.conf.json must configure blacksite-tray');
  assert.ok(rustLib.includes('WindowEvent::DragDrop'), 'lib.rs must listen to WindowEvent::DragDrop');
  assert.ok(rustLib.includes('desktop:file-drop'), 'lib.rs must emit desktop:file-drop');
  assert.ok(rustLib.includes('blacksite-tray'), 'lib.rs must bind blacksite-tray menu and click handlers');
  assert.ok(rustLib.includes('minimize_to_tray_on_close'), 'lib.rs must track minimize_to_tray_on_close');
  assert.equal(bridgeSrc.includes('isElectron'), false, 'desktopBridgeService.ts must not contain isElectron');

  // Download/install speed & Node 24 GitHub Actions invariants
  const rustDownloader = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'downloader.rs'), 'utf8');
  const rustModManager = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'mod_manager.rs'), 'utf8');
  assert.ok(rustDownloader.includes('DOWNLOAD_CLIENT'), 'downloader.rs must reuse pooled DOWNLOAD_CLIENT');
  assert.ok(rustDownloader.includes('BufWriter'), 'downloader.rs must use buffered disk writes');
  assert.ok(rustArchive.includes('BufWriter'), 'archive.rs must use buffered ZIP writes');
  assert.ok(rustModManager.includes('spawn_blocking'), 'mod_manager.rs must offload extraction/routing via spawn_blocking');
  assert.ok(tauriCi.includes('actions/checkout@v7'), 'tauri-ci.yml must use actions/checkout@v7');
  assert.ok(tauriCi.includes('actions/setup-node@v7'), 'tauri-ci.yml must use actions/setup-node@v7');
  assert.ok(tauriCi.includes('actions/upload-artifact@v6'), 'tauri-ci.yml must use actions/upload-artifact@v6');
  assert.ok(tauriRelease.includes('actions/checkout@v7'), 'tauri-release.yml must use actions/checkout@v7');
  assert.ok(tauriRelease.includes('actions/setup-node@v7'), 'tauri-release.yml must use actions/setup-node@v7');
});
