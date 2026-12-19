// Fails the installer build when package.json and the Inno Setup scripts
// disagree, so Settings > About, the setup filenames and Add/Remove Programs
// cannot drift. Both the server setup (hris.iss) and the client setup
// (hris-client.iss) must carry the package version.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let failed = false;

function checkVersion(file, label) {
  const full = path.join(__dirname, file);
  if (!fs.existsSync(full)) {
    console.error(`${label}: ${file} not found.`);
    failed = true;
    return;
  }
  const iss = fs.readFileSync(full, 'utf8');
  const match = iss.match(/^#define\s+AppVersion\s+"([^"]+)"/m);
  if (!match) {
    console.error(`${label}: #define AppVersion not found in installer/${file}.`);
    failed = true;
    return;
  }
  if (match[1] !== pkg.version) {
    console.error(`Version mismatch: package.json is ${pkg.version}, installer/${file} is ${match[1]}. Bump both.`);
    failed = true;
    return;
  }
  console.log(`${label}: installer/${file} matches package.json (${pkg.version})`);
}

checkVersion('hris.iss', 'Server setup');
checkVersion('hris-client.iss', 'Client setup');

if (failed) process.exit(1);
console.log(`Version consistent: ${pkg.version}`);
