#!/usr/bin/env node
// Guard rails for the HRIS installer build.
//
// The 1.3.21 setup was built from an incomplete/stale payload: the whole
// backend/node_modules folder and the new app.asar were missing, so the
// installed app did not start. This script fails the build before ISCC can
// package a broken payload, and after ISCC checks the setup file exists.
//
// Modes (server setup):
//   node installer/verify-build.js pre      check sources, remove stale release/win-unpacked
//   node installer/verify-build.js payload  check release/win-unpacked before ISCC
//   node installer/verify-build.js setup    check installer/output/server setup file after ISCC
//
// Modes (client setup):
//   node installer/verify-build.js client-pre      check sources, remove stale release-client/win-unpacked
//   node installer/verify-build.js client-payload  check release-client/win-unpacked before ISCC
//   node installer/verify-build.js client-setup    check installer/output/client/{public,private} setup file after ISCC

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const releaseDir = path.join(root, 'release', 'win-unpacked');
const releaseClientDir = path.join(root, 'release-client', 'win-unpacked');
const resourcesDir = path.join(releaseDir, 'resources');
const installerDir = path.join(root, 'installer');
const outputDir = path.join(installerDir, 'output', 'server');
const outputClientRoot = path.join(installerDir, 'output', 'client');

const failures = [];
function fail(message) { failures.push(message); }
function ok(message) { console.log(`  [ OK ] ${message}`); }
function info(message) { console.log(`  ${message}`); }

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function requireFile(relPath, label) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    fail(`${label || relPath} is missing: ${full}`);
    return false;
  }
  ok(`${label || relPath}`);
  return true;
}

function countFiles(dir) {
  let count = 0;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else count += 1;
    }
  }
  return count;
}

function readAsarVersion(asarPath) {
  // app.asar keeps package.json as plain text inside the archive. The first
  // "version" field is the app version.
  const buffer = fs.readFileSync(asarPath);
  const text = buffer.toString('latin1');
  const match = text.match(/"version"\s*:\s*"([^"]+)"/);
  return match ? match[1] : '';
}

function readAsarProductName(asarPath) {
  const buffer = fs.readFileSync(asarPath);
  const text = buffer.toString('latin1');
  const match = text.match(/"productName"\s*:\s*"([^"]+)"/);
  return match ? match[1] : '';
}

function checkInstallerSources() {
  const requiredSources = [
    ['backend/server.js', 'backend server'],
    ['backend/package.json', 'backend package.json'],
    ['backend/node_modules/express/package.json', 'backend node_modules (express)'],
    ['shared/tableIII.json', 'shared tableIII.json'],
    ['desktop/main.js', 'desktop main process'],
    ['desktop/connectionPath.js', 'desktop connection classifier'],
    ['desktop/google-auth.html', 'Google sign-in toolbar'],
    ['desktop/google-auth-preload.js', 'Google sign-in toolbar preload'],
    ['frontend/package.json', 'frontend package.json'],
    ['installer/tools/nssm.exe', 'installer nssm.exe'],
    ['installer/tools/vc_redist.x64.exe', 'installer vc_redist.x64.exe'],
    ['installer/config/.env.bundle', 'installer config .env.bundle'],
    ['installer/certs-public/dotr-hris-codesign.cer', 'installer public certificate'],
    ['installer/mysql/mysql-8.4.13.1-winx64.msi', 'installer MySQL MSI'],
    ['installer/mysql/schema.sql', 'installer schema.sql'],
    ['installer/mysql/seed.sql', 'installer seed.sql'],
    ['installer/scripts/check-install.ps1', 'installer check-install.ps1'],
    ['installer/scripts/check-install.cmd', 'installer check-install.cmd'],
    ['installer/scripts/setup-database.ps1', 'installer setup-database.ps1'],
    ['installer/scripts/setup-tailscale.ps1', 'installer setup-tailscale.ps1'],
    ['installer/scripts/uninstall-tailscale.ps1', 'installer uninstall-tailscale.ps1'],
    ['installer/tailscale/tailscale-setup-1.106.6-amd64.msi', 'installer Tailscale MSI'],
    ['installer/scripts/init-config.ps1', 'installer init-config.ps1'],
    ['installer/scripts/install-service.ps1', 'installer install-service.ps1'],
    ['installer/scripts/uninstall-service.ps1', 'installer uninstall-service.ps1'],
    ['installer/scripts/uninstall-database.ps1', 'installer uninstall-database.ps1'],
    ['installer/scripts/set-db-settings.ps1', 'installer set-db-settings.ps1'],
    ['installer/scripts/set-app-secrets.ps1', 'installer set-app-secrets.ps1'],
    ['installer/scripts/db-tool.js', 'installer db-tool.js'],
  ];
  for (const [rel, label] of requiredSources) requireFile(rel, label);

  const issPath = path.join(installerDir, 'hris.iss');
  if (fs.existsSync(issPath)) {
    const iss = fs.readFileSync(issPath, 'utf8');
    if (!/CheckCode\s*:=\s*RunInstallCheck\(\)/.test(iss)) {
      fail('installer/hris.iss does not call RunInstallCheck(); the install check would be skipped.');
    } else {
      ok('hris.iss runs the install check');
    }
    for (const needle of ['scripts\\check-install.ps1', 'scripts\\check-install.cmd', 'install-check.txt']) {
      if (!iss.includes(needle)) {
        fail(`installer/hris.iss does not reference ${needle}.`);
      }
    }
    if (!/setup-tailscale\.ps1/.test(iss)) {
      fail('installer/hris.iss does not run setup-tailscale.ps1; the bundled Tailscale MSI would not be installed.');
    } else {
      ok('hris.iss runs the Tailscale setup step');
    }
    if (iss.includes('Source: "config\\tailscale.json"')) {
      fail('installer/hris.iss embeds a Tailscale auth key config. The server signs in manually; do not ship a server auth key.');
    } else {
      ok('hris.iss ships no Tailscale auth key');
    }
    if (!iss.includes('-ForceUnattended')) {
      fail('installer/hris.iss does not pass -ForceUnattended to setup-tailscale.ps1; the server would not stay connected after logout or reboot.');
    } else {
      ok('hris.iss sets Tailscale Unattended Mode for the server');
    }
  } else {
    fail('installer/hris.iss is missing.');
  }

  // Every dependency declared by the backend must already be installed. A
  // missing backend/node_modules folder is the exact fault that made 1.3.21
  // install without a backend.
  try {
    const backendPkg = readJson(path.join(root, 'backend', 'package.json'));
    const deps = Object.keys(backendPkg.dependencies || {});
    for (const dep of deps) {
      const pkgFile = path.join(root, 'backend', 'node_modules', dep, 'package.json');
      if (!fs.existsSync(pkgFile)) {
        fail(`backend dependency "${dep}" is not installed in backend/node_modules. Run "npm install --prefix backend".`);
      }
    }
  } catch (err) {
    fail(`Could not read backend/package.json: ${err.message}`);
  }
}

function removeStalePayload() {
  if (!fs.existsSync(releaseDir)) {
    info('No old release/win-unpacked to remove.');
    return;
  }
  try {
    fs.rmSync(releaseDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 1000 });
    ok('Removed old release/win-unpacked so no stale files can be packaged.');
  } catch (err) {
    fail(
      `Could not remove old release/win-unpacked (${err.code || err.message}). ` +
      'Close DOTr HRIS, the backend, VS Code and any file explorer window on release\\win-unpacked, then run the build again.'
    );
  }
}

function checkPayload() {
  const pkg = readJson(path.join(root, 'package.json'));
  const version = pkg.version;

  if (!fs.existsSync(releaseDir)) {
    fail(`release/win-unpacked is missing. Run "npm run package:dir" first.`);
    return;
  }

  const requiredPayload = [
    ['DOTr HRIS.exe', 'app executable'],
    ['resources/app.asar', 'app.asar'],
    ['resources/backend/server.js', 'backend server.js'],
    ['resources/backend/package.json', 'backend package.json'],
    ['resources/frontend/dist/index.html', 'frontend build'],
    ['resources/shared/tableIII.json', 'shared/tableIII.json'],
  ];

  for (const [rel, label] of requiredPayload) {
    const full = path.join(releaseDir, rel);
    if (!fs.existsSync(full)) fail(`${label} is missing from the payload: ${full}`);
    else ok(`${label}`);
  }

  let backendPkg = null;
  try {
    backendPkg = readJson(path.join(root, 'backend', 'package.json'));
  } catch (err) {
    fail(`Could not read backend/package.json: ${err.message}`);
  }
  if (backendPkg) {
    for (const dep of Object.keys(backendPkg.dependencies || {})) {
      const full = path.join(resourcesDir, 'backend', 'node_modules', dep, 'package.json');
      if (!fs.existsSync(full)) {
        fail(`backend dependency "${dep}" is missing from resources/backend/node_modules.`);
      }
    }
    const modulesDir = path.join(resourcesDir, 'backend', 'node_modules');
    if (fs.existsSync(modulesDir)) {
      const count = countFiles(modulesDir);
      if (count < 500) {
        fail(`resources/backend/node_modules looks incomplete (${count} files).`);
      } else {
        ok(`backend node_modules present (${count} files)`);
      }
    } else {
      fail('resources/backend/node_modules is missing from the payload.');
    }
  }

  const asarPath = path.join(resourcesDir, 'app.asar');
  if (fs.existsSync(asarPath)) {
    const asarVersion = readAsarVersion(asarPath);
    if (asarVersion !== version) {
      fail(`Payload app.asar version is "${asarVersion || 'unknown'}", but package.json is "${version}". ` +
        'The payload is stale or incomplete; run the full "npm run installer:build".');
    } else {
      ok(`Payload app.asar version matches package.json (${version})`);
    }
  }

  // The installed backend must not carry development logs, secrets, test keys
  // or certificates.
  const backendDir = path.join(resourcesDir, 'backend');
  if (fs.existsSync(backendDir)) {
    const entries = fs.readdirSync(backendDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'logs' || entry.name === 'certs' || entry.name === 'tests') {
        fail(`Forbidden folder in payload: resources/backend/${entry.name}`);
      }
      if (entry.name.startsWith('.env')) {
        fail(`Forbidden env file in payload: resources/backend/${entry.name}`);
      }
    }
  }
}

function checkClientSources() {
  const requiredSources = [
    ['desktop/main.js', 'desktop main process'],
    ['desktop/connectionPath.js', 'desktop connection classifier'],
    ['desktop/preload.js', 'desktop preload'],
    ['desktop/connect.html', 'server connect prompt'],
    ['desktop/connect-preload.js', 'server connect preload'],
    ['desktop/google-auth.html', 'Google sign-in toolbar'],
    ['desktop/google-auth-preload.js', 'Google sign-in toolbar preload'],
    ['electron-builder.client.json', 'client builder config'],
    ['installer/hris-client.iss', 'client setup script'],
    ['installer/certs-public/dotr-hris-codesign.cer', 'installer public certificate'],
    ['installer/tailscale/tailscale-setup-1.106.6-amd64.msi', 'installer Tailscale MSI'],
    ['installer/scripts/setup-tailscale.ps1', 'installer setup-tailscale.ps1'],
    ['installer/scripts/uninstall-tailscale.ps1', 'installer uninstall-tailscale.ps1'],
  ];
  for (const [rel, label] of requiredSources) requireFile(rel, label);

  const issPath = path.join(installerDir, 'hris-client.iss');
  if (fs.existsSync(issPath)) {
    const iss = fs.readFileSync(issPath, 'utf8');
    if (!/IsUpdateMode/.test(iss) || !/FreshInstallOnly/.test(iss)) {
      fail('installer/hris-client.iss does not handle update mode (IsUpdateMode/FreshInstallOnly). In-app client updates would not work.');
    } else {
      ok('hris-client.iss handles update mode');
    }
    if (!/EnsureClientFirewallRule/.test(iss)) {
      fail('installer/hris-client.iss does not add the discovery firewall rule.');
    }
    if (!/release-client\\win-unpacked/.test(iss)) {
      fail('installer/hris-client.iss does not reference release-client\\win-unpacked.');
    }
    if (!/setup-tailscale\.ps1/.test(iss)) {
      fail('installer/hris-client.iss does not run setup-tailscale.ps1; the bundled Tailscale MSI would not be installed.');
    } else {
      ok('hris-client.iss runs the Tailscale setup step');
    }
    const clientKeyPath = path.join(installerDir, 'config', 'tailscale-client.json');
    if (/tailscale-client\.json/.test(iss) && fs.existsSync(clientKeyPath)) {
      ok('hris-client.iss ships installer/config/tailscale-client.json (private build if it holds a key; do not publish with device approval off)');
    } else {
      ok('hris-client.iss ships no embedded Tailscale auth key');
    }
    if (!/\{src\}\\tailscale\.json/.test(iss)) {
      fail('installer/hris-client.iss does not read optional tailscale.json from the setup folder; clients could not auto-join from a key file next to the setup exe.');
    } else {
      ok('hris-client.iss reads optional tailscale.json next to the setup exe');
    }
  }
}

function removeStaleClientPayload() {
  if (!fs.existsSync(releaseClientDir)) {
    info('No old release-client/win-unpacked to remove.');
    return;
  }
  try {
    fs.rmSync(releaseClientDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 1000 });
    ok('Removed old release-client/win-unpacked so no stale files can be packaged.');
  } catch (err) {
    fail(
      `Could not remove old release-client/win-unpacked (${err.code || err.message}). ` +
      'Close DOTr HRIS Client, VS Code and any file explorer window on release-client\\win-unpacked, then run the build again.'
    );
  }
}

function checkClientPayload() {
  const pkg = readJson(path.join(root, 'package.json'));
  const version = pkg.version;

  if (!fs.existsSync(releaseClientDir)) {
    fail(`release-client/win-unpacked is missing. Run "npm run package:client" first.`);
    return;
  }

  const requiredPayload = [
    ['DOTr HRIS Client.exe', 'client executable'],
    ['resources/app.asar', 'app.asar'],
  ];
  for (const [rel, label] of requiredPayload) {
    const full = path.join(releaseClientDir, rel);
    if (!fs.existsSync(full)) fail(`${label} is missing from the payload: ${full}`);
    else ok(`${label}`);
  }

  // The client must stay a thin shell: no backend, no database files, no
  // local frontend copy. Those belong to the server setup only.
  const clientResources = path.join(releaseClientDir, 'resources');
  for (const forbidden of ['backend', 'frontend', 'shared']) {
    if (fs.existsSync(path.join(clientResources, forbidden))) {
      fail(`Client payload must not contain resources/${forbidden}. Rebuild with electron-builder.client.json.`);
    } else {
      ok(`no resources/${forbidden} in client payload`);
    }
  }

  // The splash window and theme artwork must ship with the client; the UI itself
  // is loaded from the server, so these are the only local images it needs.
  const requiredAssets = [
    ['resources/client-assets/Dotr_logo.png', 'client splash logo'],
    ['resources/client-assets/assets/themes/dark/wallpaper.png', 'client splash wallpaper (dark)'],
    ['resources/client-assets/assets/themes/light/wallpaper.png', 'client splash wallpaper (light)'],
  ];
  for (const [rel, label] of requiredAssets) {
    const full = path.join(releaseClientDir, rel);
    if (!fs.existsSync(full)) fail(`${label} is missing from the payload: ${full}`);
    else ok(`${label}`);
  }

  const asarPath = path.join(clientResources, 'app.asar');
  if (fs.existsSync(asarPath)) {
    const asarVersion = readAsarVersion(asarPath);
    if (asarVersion !== version) {
      fail(`Client app.asar version is "${asarVersion || 'unknown'}", but package.json is "${version}". ` +
        'The payload is stale or incomplete; run the full "npm run installer:build:client".');
    } else {
      ok(`Client app.asar version matches package.json (${version})`);
    }
    const asarProductName = readAsarProductName(asarPath);
    if (asarProductName !== 'DOTr HRIS Client') {
      fail(`Client app.asar productName is "${asarProductName || 'unknown'}". ` +
        'Set extraMetadata.productName in electron-builder.client.json so the client gets its own ' +
        'userData/single-instance profile instead of sharing hr-system-1 with the server app.');
    } else {
      ok(`Client app.asar productName is "${asarProductName}"`);
    }
  }
}

function checkClientSetup() {
  const pkg = readJson(path.join(root, 'package.json'));
  const iss = fs.readFileSync(path.join(installerDir, 'hris-client.iss'), 'utf8');
  const match = iss.match(/#define\s+AppVersion\s+"([^"]+)"/);
  const issVersion = match ? match[1] : '';
  if (issVersion !== pkg.version) {
    fail(`installer/hris-client.iss AppVersion is "${issVersion}", but package.json is "${pkg.version}".`);
  } else {
    ok(`hris-client.iss AppVersion matches package.json (${pkg.version})`);
  }
  // The build is private (embedded Tailscale key) when installer/config/tailscale-client.json
  // exists, and public (key-free) otherwise. The ISS file uses the same rule.
  const keyed = fs.existsSync(path.join(installerDir, 'config', 'tailscale-client.json'));
  const kindDir = keyed ? 'private' : 'public';
  const version = issVersion || pkg.version;
  const fileName = keyed
    ? `DOTr-HRIS-Client-Setup-${version}-private-keyed.exe`
    : `DOTr-HRIS-Client-Setup-${version}.exe`;
  const setupPath = path.join(outputClientRoot, kindDir, fileName);
  if (!fs.existsSync(setupPath)) {
    fail(`Client setup file was not produced: ${setupPath}`);
    return;
  }
  const size = fs.statSync(setupPath).size;
  if (size < 40 * 1024 * 1024) {
    fail(`Client setup file looks too small (${size} bytes): ${setupPath}. The payload was probably incomplete.`);
  } else {
    ok(`Client setup file exists (${fileName}, ${size} bytes)`);
  }
}

function checkSetup() {
  const pkg = readJson(path.join(root, 'package.json'));
  const iss = fs.readFileSync(path.join(installerDir, 'hris.iss'), 'utf8');
  const match = iss.match(/#define\s+AppVersion\s+"([^"]+)"/);
  const issVersion = match ? match[1] : '';
  if (issVersion !== pkg.version) {
    fail(`installer/hris.iss AppVersion is "${issVersion}", but package.json is "${pkg.version}".`);
  } else {
    ok(`hris.iss AppVersion matches package.json (${pkg.version})`);
  }
  const outputMatch = iss.match(/OutputBaseFilename\s*=\s*([^\r\n]+)/);
  const baseName = (outputMatch ? outputMatch[1] : 'DOTr-HRIS-Setup-{#AppVersion}').trim();
  const fileName = `${baseName.replace('{#AppVersion}', issVersion || pkg.version)}.exe`;
  const setupPath = path.join(outputDir, fileName);
  if (!fs.existsSync(setupPath)) {
    fail(`Setup file was not produced: ${setupPath}`);
    return;
  }
  const size = fs.statSync(setupPath).size;
  if (size < 150 * 1024 * 1024) {
    fail(`Setup file looks too small (${size} bytes): ${setupPath}. The payload was probably incomplete.`);
  } else {
    ok(`Setup file exists (${fileName}, ${size} bytes)`);
  }
}

try {
  const mode = process.argv[2] || '';
  console.log(`HRIS build verification (${mode || 'no mode'})`);
  if (mode === 'pre') {
    checkInstallerSources();
    if (failures.length === 0) removeStalePayload();
  } else if (mode === 'payload') {
    checkPayload();
  } else if (mode === 'setup') {
    checkSetup();
  } else if (mode === 'client-pre') {
    checkClientSources();
    if (failures.length === 0) removeStaleClientPayload();
  } else if (mode === 'client-payload') {
    checkClientPayload();
  } else if (mode === 'client-setup') {
    checkClientSetup();
  } else {
    fail('Unknown mode. Use: pre | payload | setup | client-pre | client-payload | client-setup');
  }
} catch (err) {
  fail(`Unexpected error: ${err.message}`);
}

if (failures.length > 0) {
  console.error('\nBuild verification FAILED:');
  for (const message of failures) console.error(`  [FAIL] ${message}`);
  process.exit(1);
}

console.log('\nBuild verification passed.');
process.exit(0);
