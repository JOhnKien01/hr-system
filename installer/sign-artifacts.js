// Signs the packaged app exe ("app") or the built setup exe ("setup") with the
// local self-signed code signing certificate in installer/certs/.
//
// The private key and its password stay untracked. If they are missing the
// build fails instead of shipping an unsigned setup. Self-signed signatures are
// trusted only on PCs that install installer/certs/dotr-hris-codesign.cer in
// Trusted Root and Trusted Publishers.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const target = process.argv[2];

let file;
if (target === 'app') {
  file = path.join(root, 'release', 'win-unpacked', 'DOTr HRIS.exe');
} else if (target === 'setup') {
  file = path.join(root, 'installer', 'output', 'server', `DOTr-HRIS-Setup-Server-${pkg.version}.exe`);
} else if (target === 'client-app') {
  file = path.join(root, 'release-client', 'win-unpacked', 'DOTr HRIS Client.exe');
} else if (target === 'client-setup') {
  const keyed = fs.existsSync(path.join(__dirname, 'config', 'tailscale-client.json'));
  const kindDir = keyed ? 'private' : 'public';
  const fileName = keyed
    ? `DOTr-HRIS-Client-Setup-${pkg.version}-private-keyed.exe`
    : `DOTr-HRIS-Client-Setup-${pkg.version}.exe`;
  file = path.join(root, 'installer', 'output', 'client', kindDir, fileName);
} else {
  console.error('Usage: node installer/sign-artifacts.js <app|setup|client-app|client-setup>');
  process.exit(1);
}

if (!fs.existsSync(file)) {
  console.error(`File to sign not found: ${file}`);
  process.exit(1);
}

const certDir = path.join(__dirname, 'certs');
const pfxPath = path.join(certDir, 'dotr-hris-codesign.pfx');
const passwordPath = path.join(certDir, 'pfx-password.txt');
for (const required of [pfxPath, passwordPath]) {
  if (!fs.existsSync(required)) {
    console.error(`Code signing file missing: ${required}. The build cannot produce a signed exe without it.`);
    process.exit(1);
  }
}

function findSignTool() {
  const kits = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  if (fs.existsSync(kits)) {
    const versions = fs.readdirSync(kits).filter((name) => /^\d+\.\d+\.\d+\.\d+$/.test(name)).sort().reverse();
    for (const version of versions) {
      const candidate = path.join(kits, version, 'x64', 'signtool.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  try {
    const found = execFileSync('where.exe', ['signtool.exe'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
    if (found && fs.existsSync(found)) return found;
  } catch {}
  return '';
}

const signtool = findSignTool();
if (!signtool) {
  console.error('signtool.exe not found. Install the Windows SDK (Signing Tools) and build again.');
  process.exit(1);
}

const password = fs.readFileSync(passwordPath, 'utf8').trim();
execFileSync(
  signtool,
  ['sign', '/fd', 'sha256', '/f', pfxPath, '/p', password, '/d', `${pkg.name} ${pkg.version}`, file],
  { stdio: 'inherit' }
);

// Setup installs certs-public/dotr-hris-codesign.cer into the machine stores,
// so the exe must be signed with exactly that certificate.
const publicCertPath = path.join(__dirname, 'certs-public', 'dotr-hris-codesign.cer');
if (!fs.existsSync(publicCertPath)) {
  console.error(`Public certificate missing: ${publicCertPath}. Copy it from installer/certs/.`);
  process.exit(1);
}

// The certificate is self-signed, so a fresh office PC reports NotTrusted until
// setup adds the public certificate. What matters here is that a signature
// exists, names the expected publisher, and matches the shipped certificate.
const verify = execFileSync(
  'powershell.exe',
  ['-NoProfile', '-Command', `(Get-AuthenticodeSignature -LiteralPath '${file.replace(/'/g, "''")}') | Select-Object Status, @{n='Subject';e={$_.SignerCertificate.Subject}}, @{n='Thumbprint';e={$_.SignerCertificate.Thumbprint}} | ConvertTo-Json -Compress`],
  { encoding: 'utf8' }
).trim();
const result = JSON.parse(verify);
if (!result.Subject || !result.Subject.includes('jjcompany')) {
  console.error(`Signature check failed for ${file}: ${verify}`);
  process.exit(1);
}
const publicCertThumb = execFileSync(
  'powershell.exe',
  ['-NoProfile', '-Command', `(New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 '${publicCertPath.replace(/'/g, "''")}').Thumbprint`],
  { encoding: 'utf8' }
).trim();
if ((result.Thumbprint || '').toUpperCase() !== publicCertThumb.toUpperCase()) {
  console.error(`Signer thumbprint ${result.Thumbprint} does not match shipped certificate ${publicCertThumb}. Copy the current .cer from installer/certs/ to installer/certs-public/.`);
  process.exit(1);
}
console.log(`Signed ${path.basename(file)} with ${result.Subject} (status on this PC: ${result.Status}).`);
