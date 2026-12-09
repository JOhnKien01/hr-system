const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');

<<<<<<< HEAD
const BACKUP_DIR = path.join(__dirname, '..', 'storage', 'backups');
=======
// Allow the install layout (read-only Program Files) to relocate backups via env.
const BACKUP_DIR = process.env.BACKUP_DIR && String(process.env.BACKUP_DIR).trim()
  ? path.resolve(String(process.env.BACKUP_DIR).trim())
  : path.join(__dirname, '..', 'storage', 'backups');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

function ensureBackupDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function getBackupKey() {
  const raw = String(process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    throw new Error('BACKUP_ENCRYPTION_KEY is not set.');
  }
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be a 32-byte key encoded as base64.');
  }
  return key;
}

function runCommand(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    const shellCommand = /\s/.test(command) ? `"${command}"` : command;
    const proc = spawn(shellCommand, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: /\s/.test(command),
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.stderr.on('data', (chunk) => { stderr += chunk; });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${command} exited with code ${code}: ${stderr || stdout}`));
    });
  });
}

function safeId(id) {
  if (typeof id !== 'string' || !/^BKP-[A-Za-z0-9_-]+$/.test(id)) {
    throw new Error('Invalid backup id.');
  }
  return id;
}

async function createBackup() {
  ensureBackupDir();
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const suffix = crypto.randomBytes(3).toString('hex');
  const id = `BKP-${stamp}-${suffix}`;
  const base = path.join(BACKUP_DIR, id);
  const sqlPath = `${base}.sql`;
  const gzPath = `${base}.sql.gz`;
  const encPath = `${base}.sql.gz.enc`;
  const manifestPath = `${base}.json`;

  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || '3306';
  const user = process.env.DB_USER;
  const database = process.env.DB_NAME;
  if (!user || !database) {
    throw new Error('DB_USER and DB_NAME must be set to create a backup.');
  }

  const mysqldumpBin = process.env.MYSQLDUMP_PATH || 'mysqldump';
  await runCommand(mysqldumpBin, [
    `--host=${host}`,
    `--port=${port}`,
    `--user=${user}`,
    '--single-transaction',
    '--routines',
    '--triggers',
    '--result-file=' + sqlPath,
    database,
  ], { MYSQL_PWD: process.env.DB_PASSWORD || '' });

  const raw = fs.readFileSync(sqlPath);
  const gz = zlib.gzipSync(raw);
  fs.writeFileSync(gzPath, gz);

  const key = getBackupKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(gz), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: iv(12) + authTag(16) + ciphertext
  fs.writeFileSync(encPath, Buffer.concat([iv, tag, ciphertext]));

  const stat = fs.statSync(encPath);
  const manifest = {
    id,
    createdAt: new Date().toISOString(),
    size: stat.size,
    file: path.basename(encPath),
    checksum: crypto.createHash('sha256').update(fs.readFileSync(encPath)).digest('hex'),
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  for (const p of [sqlPath, gzPath]) {
    try { fs.unlinkSync(p); } catch { /* ignore */ }
  }

  return manifest;
}

function listBackups() {
  ensureBackupDir();
  const files = fs.readdirSync(BACKUP_DIR);
  const manifests = files
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, f), 'utf8'));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  manifests.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return manifests;
}

function deleteBackup(id) {
  const safe = safeId(id);
  ensureBackupDir();
  const prefix = path.join(BACKUP_DIR, safe);
  for (const suffix of ['.sql.gz.enc', '.json', '.sql', '.sql.gz']) {
    try { fs.unlinkSync(prefix + suffix); } catch { /* ignore */ }
  }
}

function getBackupFilePath(id) {
  const safe = safeId(id);
  const manifestPath = path.join(BACKUP_DIR, `${safe}.json`);
  if (!fs.existsSync(manifestPath)) throw new Error('Backup not found.');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  return { manifest, filePath: path.join(BACKUP_DIR, manifest.file) };
}

module.exports = {
  createBackup,
  listBackups,
  deleteBackup,
  getBackupFilePath,
  BACKUP_DIR,
};