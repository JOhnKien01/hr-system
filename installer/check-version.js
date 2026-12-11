// Fails the installer build when package.json and installer/hris.iss disagree,
// so Settings > About, the setup filename and Add/Remove Programs cannot drift.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const iss = fs.readFileSync(path.join(__dirname, 'hris.iss'), 'utf8');
const match = iss.match(/^#define\s+AppVersion\s+"([^"]+)"/m);

if (!match) {
  console.error('installer/hris.iss: #define AppVersion not found.');
  process.exit(1);
}
if (match[1] !== pkg.version) {
  console.error(`Version mismatch: package.json is ${pkg.version}, installer/hris.iss is ${match[1]}. Bump both.`);
  process.exit(1);
}
console.log(`Version consistent: ${pkg.version}`);
