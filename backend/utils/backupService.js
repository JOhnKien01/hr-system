const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');

// Allow the install layout (read-only Program Files) to relocate backups via env.
const BACKUP_DIR = process.env.BACKUP_DIR && String(process.env.BACKUP_DIR).trim()
  ? path.resolve(String(process.env.BACKUP_DIR).trim())
  : path.join(__dirname, '..', 'storage', 'backups');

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
    // Without this, mysqldump 8 insists on the PROCESS privilege to read
    // tablespace metadata. The application runs as a user that only has rights
    // on its own database, so the dump would fail; a logical backup does not
    // need tablespaces.
    '--no-tablespaces',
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

function getMysqlBin() {
  const dump = String(process.env.MYSQLDUMP_PATH || '').trim();
  if (dump) {
    const dir = path.dirname(dump);
    for (const name of ['mysql.exe', 'mysql']) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return process.platform === 'win32' ? 'mysql.exe' : 'mysql';
}

function decryptBackupBuffer(encBuffer) {
  const key = getBackupKey();
  if (!Buffer.isBuffer(encBuffer) || encBuffer.length < 28) {
    throw new Error('Invalid or corrupt backup file.');
  }
  const iv = encBuffer.subarray(0, 12);
  const tag = encBuffer.subarray(12, 28);
  const ciphertext = encBuffer.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  let gz;
  try {
    gz = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    throw new Error('Backup decryption failed: ' + (err.message || 'bad key or tampered data.'));
  }
  try {
    return zlib.gunzipSync(gz);
  } catch (err) {
    throw new Error('Backup decompression failed: ' + (err.message || 'corrupt gzip.'));
  }
}

function validateSqlBuffer(sqlBuffer) {
  if (!Buffer.isBuffer(sqlBuffer) || sqlBuffer.length === 0) {
    throw new Error('Backup contains no data.');
  }
  const head = sqlBuffer.toString('utf8', 0, Math.min(sqlBuffer.length, 8192));
  if (!/MySQL dump|CREATE TABLE|INSERT INTO|DROP TABLE/i.test(head)) {
    throw new Error('Backup does not look like a valid database dump.');
  }
}

function runMysqlImport(mysqlBin, args, sqlBuffer, env) {
  return new Promise((resolve, reject) => {
    const shellCommand = /\s/.test(mysqlBin) ? `"${mysqlBin}"` : mysqlBin;
    const proc = spawn(shellCommand, args, {
      env: { ...process.env, ...(env || {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: /\s/.test(mysqlBin),
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.stderr.on('data', (chunk) => { stderr += chunk; });
    proc.on('error', reject);
    proc.stdin.on('error', () => { /* ignore broken pipe */ });
    proc.stdin.write(sqlBuffer);
    proc.stdin.end();
    proc.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${mysqlBin} exited with code ${code}: ${stderr || stdout}`));
    });
  });
}

async function restoreLocalBackup(id) {
  const safe = safeId(id);
  const { manifest, filePath } = getBackupFilePath(safe);
  if (!fs.existsSync(filePath)) throw new Error('Backup file not found.');
  const enc = fs.readFileSync(filePath);
  if (manifest && manifest.checksum) {
    const checksum = crypto.createHash('sha256').update(enc).digest('hex');
    if (checksum !== manifest.checksum) {
      throw new Error('Backup checksum mismatch; file may be corrupt.');
    }
  }
  const sql = decryptBackupBuffer(enc);
  validateSqlBuffer(sql);

  // Safety backup before touching the database.
  let safetyManifest = null;
  try {
    safetyManifest = await createBackup();
  } catch (err) {
    throw new Error('Could not create a safety backup before restore: ' + (err.message || 'unknown error.'));
  }

  const host = process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || '3306';
  const user = process.env.DB_USER;
  const database = process.env.DB_NAME;
  if (!user || !database) throw new Error('DB_USER and DB_NAME must be set to restore.');
  const mysqlBin = getMysqlBin();
  await runMysqlImport(mysqlBin, [
    `--host=${host}`,
    `--port=${port}`,
    `--user=${user}`,
    '--default-character-set=utf8mb4',
    database,
  ], sql, { MYSQL_PWD: process.env.DB_PASSWORD || '' });

  return { restored: safe, safetyBackup: safetyManifest };
}

async function retrieveCloudBackup(fileId) {
  const id = String(fileId || '').trim();
  if (!id) throw new Error('Backup id is required.');
  const enc = await driveServiceDownload(id);
  // Validate before persisting so a corrupt/tampered cloud file never lands
  // in local backups.
  const sql = decryptBackupBuffer(enc);
  validateSqlBuffer(sql);

  ensureBackupDir();
  // Generate a unique local backup id.
  let newId = null;
  for (let attempt = 0; attempt < 5 && !newId; attempt++) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const suffix = crypto.randomBytes(3).toString('hex');
    const candidate = `BKP-${stamp}-${suffix}`;
    if (!fs.existsSync(path.join(BACKUP_DIR, `${candidate}.json`))) {
      newId = candidate;
    }
  }
  if (!newId) throw new Error('Could not allocate a local backup id.');

  const base = path.join(BACKUP_DIR, newId);
  const encPath = `${base}.sql.gz.enc`;
  const manifestPath = `${base}.json`;
  fs.writeFileSync(encPath, enc);
  const stat = fs.statSync(encPath);
  const manifest = {
    id: newId,
    createdAt: new Date().toISOString(),
    size: stat.size,
    file: path.basename(encPath),
    checksum: crypto.createHash('sha256').update(enc).digest('hex'),
    source: 'cloud',
    cloudFileId: id,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return manifest;
}

// Lazy require to avoid circular dependency at module load.
function driveServiceDownload(fileId) {
  const driveService = require('./driveService');
  return driveService.downloadCloudBackup(fileId);
}

module.exports = {
  createBackup,
  listBackups,
  deleteBackup,
  getBackupFilePath,
  decryptBackupBuffer,
  restoreLocalBackup,
  retrieveCloudBackup,
  BACKUP_DIR,
};