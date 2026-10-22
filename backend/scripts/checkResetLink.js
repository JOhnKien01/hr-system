// Shows the reset link the backend would mail right now, and how it changes
// with the deployment configuration.
//
//   node scripts/checkResetLink.js
//
// With no configuration the address is detected from the machine's network
// interfaces, so moving the app to another network changes the link
// automatically.
const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local') });
const { buildResetUrl, resolveFrontendOrigin, baseUrl, lanHost, frontendPort, resetPath } = require('../utils/appUrl');
const { listLanAddresses } = require('../utils/lanAddress');

console.log('Detected LAN addresses:');
for (const candidate of listLanAddresses()) {
  console.log(`  ${candidate.address.padEnd(16)} ${candidate.name}  (score ${candidate.score}${candidate.virtual ? ', virtual' : ''})`);
}
console.log(`\nChosen LAN host     : ${lanHost() || '(none)'}`);
console.log(`Frontend port       : ${frontendPort()}`);
console.log(`Reset route         : ${resetPath()}`);
console.log(`Frontend base URL   : ${baseUrl() || '(not configured)'}`);

const cases = [
  ['no client origin (deployment default)', undefined],
  ['client on the detected LAN address', lanHost() && `http://${lanHost()}:${frontendPort()}`],
  ['client on an unlisted address', 'http://192.168.99.99:5173'],
  ['client on a hostile address', 'http://evil.example.com'],
  ['client on loopback', 'http://localhost:5173'],
];

console.log('');
for (const [label, candidate] of cases) {
  const origin = resolveFrontendOrigin(candidate);
  console.log(`${label}\n  -> ${origin || '(none)'}\n  -> ${buildResetUrl('a'.repeat(64), candidate) || '(no link - nothing configured)'}\n`);
}
