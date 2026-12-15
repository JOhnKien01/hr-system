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

async function createBackup(options = {}) {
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

  const mysqldumpBin = resolveMysqlBin('mysqldump');
  if (!mysqldumpBin) {
    throw new Error('MySQL backup tool (mysqldump) was not found. Set MYSQLDUMP_PATH in the configuration file to the full path of mysqldump.exe, or reinstall the app.');
  }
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
  if (options && options.auto) manifest.auto = true;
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

function isExistingFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

// Finds mysqldump or mysql even when MYSQLDUMP_PATH is empty or points to a
// folder that no longer exists. The installed app records the MySQL bin folder
// in db-settings.json next to the .env file; other installs (XAMPP, Laragon, a
// custom folder, a zip unpacked on another drive) are found by the same search.
function resolveMysqlBin(tool) {
  const fileName = process.platform === 'win32' ? `${tool}.exe` : tool;
  const dirs = [];
  const addDir = (dir) => {
    if (!dir) return;
    const resolved = path.resolve(String(dir));
    if (!dirs.includes(resolved)) dirs.push(resolved);
  };

  const configured = String(process.env.MYSQLDUMP_PATH || '').trim();
  if (configured) {
    if (tool === 'mysqldump' && isExistingFile(configured)) return configured;
    addDir(path.dirname(configured));
  }

  // db-settings.json sits next to the env file the server loaded.
  try {
    const envFile = path.resolve(__dirname, '..', process.env.ENV_FILE || '.env.local');
    const settingsPath = path.join(path.dirname(envFile), 'db-settings.json');
    if (fs.existsSync(settingsPath)) {
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      if (settings.MysqlBin) addDir(settings.MysqlBin);
      if (settings.MysqlExe) addDir(path.dirname(String(settings.MysqlExe)));
    }
  } catch { /* ignore a missing or unreadable settings file */ }

  for (const dir of String(process.env.PATH || process.env.Path || '').split(path.delimiter)) {
    addDir(dir.trim().replace(/^"|"$/g, ''));
  }

  const programRoots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432];
  for (const base of programRoots) {
    if (!base) continue;
    const mysqlRoot = path.join(base, 'MySQL');
    for (const version of ['MySQL Server 8.4', 'MySQL Server 8.0', 'MySQL Server 5.7']) {
      addDir(path.join(mysqlRoot, version, 'bin'));
    }
    try {
      for (const entry of fs.readdirSync(mysqlRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) addDir(path.join(mysqlRoot, entry.name, 'bin'));
      }
    } catch { /* MySQL is not installed under Program Files */ }
  }

  for (const root of ['C:\\', 'D:\\']) {
    addDir(path.join(root, 'mysql', 'bin'));
    addDir(path.join(root, 'xampp', 'mysql', 'bin'));
  }

  for (const dir of dirs) {
    const candidate = path.join(dir, fileName);
    if (isExistingFile(candidate)) return candidate;
  }
  return null;
}

// ── Transfer files (move data to another computer) ─────────────────────────
// A local backup is encrypted with BACKUP_ENCRYPTION_KEY, which is generated
// per machine. A backup copied to a new computer therefore cannot be opened
// there. A transfer file is the same SQL dump encrypted with a key derived
// from a file key the administrator chooses, so it opens on any install.
const TRANSFER_MAGIC = Buffer.from('HRISBK2');
const TRANSFER_MAGIC_V1 = Buffer.from('HRISBK1');
const TRANSFER_HEADER_V1_BYTES = 7 + 16 + 12 + 16;
const TRANSFER_MIN_FILE_KEY = 8;
const TRANSFER_HINT_MAX_CHARS = 120;
const TRANSFER_HINT_MAX_BYTES = 200;

function assertTransferFileKey(fileKey) {
  const value = String(fileKey || '');
  if (value.length < TRANSFER_MIN_FILE_KEY) {
    throw new Error(`The file key must be at least ${TRANSFER_MIN_FILE_KEY} characters.`);
  }
  if (value.length > 256) {
    throw new Error('The file key is too long.');
  }
  return value;
}

function normalizeFileKeyHint(hint) {
  return String(hint || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TRANSFER_HINT_MAX_CHARS);
}

// One File key per computer protects every transfer file and cloud upload.
// It is stored encrypted with the computer's BACKUP_ENCRYPTION_KEY, so the
// plain key never appears in the file, a backup, the database, or Drive.
const FILE_KEY_RECORD = path.join(BACKUP_DIR, '.file-key');

function encryptWithBackupKey(buffer) {
  const key = getBackupKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

function decryptWithBackupKey(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 29) {
    throw new Error('Invalid stored secret.');
  }
  const key = getBackupKey();
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const ciphertext = buffer.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function readFileKeyRecord() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE_KEY_RECORD, 'utf8'));
    if (!raw || !raw.key) return null;
    const fileKey = decryptWithBackupKey(Buffer.from(String(raw.key), 'base64')).toString('utf8');
    if (!fileKey) return null;
    return { fileKey, hint: normalizeFileKeyHint(raw.hint) };
  } catch {
    return null;
  }
}

function getFileKeyStatus() {
  const record = readFileKeyRecord();
  return {
    configured: Boolean(record?.fileKey),
    hint: record?.hint || '',
  };
}

function saveFileKey(fileKey, hint = '') {
  const value = assertTransferFileKey(fileKey);
  const cleanHint = normalizeFileKeyHint(hint);
  if (cleanHint && cleanHint.toLowerCase().includes(value.toLowerCase())) {
    throw new Error('Do not put the File key in the hint.');
  }
  ensureBackupDir();
  const encrypted = encryptWithBackupKey(Buffer.from(value, 'utf8'));
  fs.writeFileSync(
    FILE_KEY_RECORD,
    JSON.stringify(
      {
        key: encrypted.toString('base64'),
        hint: cleanHint,
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
  return { configured: true, hint: cleanHint };
}

function rememberFileKeyIfEmpty(fileKey, hint = '') {
  try {
    if (getFileKeyStatus().configured) return;
    saveFileKey(fileKey, hint);
  } catch {
    /* keeping the key is convenient, never a reason to fail a restore */
  }
}

function requireStoredFileKey() {
  const record = readFileKeyRecord();
  if (!record?.fileKey) {
    throw new Error('Set a Backup File key first.');
  }
  return record;
}

function deriveTransferKey(fileKey, salt) {
  return crypto.scryptSync(fileKey, salt, 32);
}

function encryptTransferBuffer(sqlBuffer, fileKey, hint = '') {
  const cleanHint = normalizeFileKeyHint(hint);
  const hintBuffer = Buffer.from(cleanHint, 'utf8').subarray(0, TRANSFER_HINT_MAX_BYTES);
  const hintLength = Buffer.alloc(2);
  hintLength.writeUInt16BE(hintBuffer.length, 0);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveTransferKey(assertTransferFileKey(fileKey), salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(zlib.gzipSync(sqlBuffer)), cipher.final()]);
  return Buffer.concat([
    TRANSFER_MAGIC,
    hintLength,
    hintBuffer,
    salt,
    iv,
    cipher.getAuthTag(),
    ciphertext,
  ]);
}

// HRISBK2 carries an optional plaintext hint before the encrypted body.
// HRISBK1 files (created before the hint existed) still open with the same key.
function parseTransferBuffer(transferBuffer) {
  if (!Buffer.isBuffer(transferBuffer) || transferBuffer.length < 7) {
    throw new Error('This is not a DOTr HRIS transfer file.');
  }
  const magic = transferBuffer.subarray(0, 7);
  if (magic.equals(TRANSFER_MAGIC_V1)) {
    if (transferBuffer.length <= TRANSFER_HEADER_V1_BYTES) {
      throw new Error('This is not a DOTr HRIS transfer file.');
    }
    return {
      hint: '',
      salt: transferBuffer.subarray(7, 23),
      iv: transferBuffer.subarray(23, 35),
      tag: transferBuffer.subarray(35, 51),
      ciphertext: transferBuffer.subarray(TRANSFER_HEADER_V1_BYTES),
    };
  }
  if (!magic.equals(TRANSFER_MAGIC)) {
    throw new Error('This is not a DOTr HRIS transfer file.');
  }
  if (transferBuffer.length < 9) {
    throw new Error('This is not a DOTr HRIS transfer file.');
  }
  const hintLength = transferBuffer.readUInt16BE(7);
  const bodyStart = 9 + hintLength;
  const headerEnd = bodyStart + 16 + 12 + 16;
  if (transferBuffer.length <= headerEnd) {
    throw new Error('This is not a DOTr HRIS transfer file.');
  }
  return {
    hint: transferBuffer.subarray(9, bodyStart).toString('utf8'),
    salt: transferBuffer.subarray(bodyStart, bodyStart + 16),
    iv: transferBuffer.subarray(bodyStart + 16, bodyStart + 28),
    tag: transferBuffer.subarray(bodyStart + 28, bodyStart + 44),
    ciphertext: transferBuffer.subarray(headerEnd),
  };
}

function getTransferHint(transferBuffer) {
  try {
    return parseTransferBuffer(transferBuffer).hint;
  } catch {
    return '';
  }
}

function decryptTransferBuffer(transferBuffer, fileKey) {
  const parsed = parseTransferBuffer(transferBuffer);
  const key = deriveTransferKey(assertTransferFileKey(fileKey), parsed.salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, parsed.iv);
  decipher.setAuthTag(parsed.tag);
  let gz;
  try {
    gz = Buffer.concat([decipher.update(parsed.ciphertext), decipher.final()]);
  } catch {
    throw new Error('Wrong file key or damaged transfer file.');
  }
  try {
    return zlib.gunzipSync(gz);
  } catch (err) {
    throw new Error('Transfer file decompression failed: ' + (err.message || 'corrupt gzip.'));
  }
}

function allocateBackupId() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const suffix = crypto.randomBytes(3).toString('hex');
    const candidate = `BKP-${stamp}-${suffix}`;
    if (!fs.existsSync(path.join(BACKUP_DIR, `${candidate}.json`))) return candidate;
  }
  throw new Error('Could not allocate a local backup id.');
}

function writeLocalBackup(sqlBuffer, extra = {}) {
  ensureBackupDir();
  const id = allocateBackupId();
  const base = path.join(BACKUP_DIR, id);
  const encPath = `${base}.sql.gz.enc`;
  const key = getBackupKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(zlib.gzipSync(sqlBuffer)), cipher.final()]);
  fs.writeFileSync(encPath, Buffer.concat([iv, cipher.getAuthTag(), ciphertext]));
  const stat = fs.statSync(encPath);
  const manifest = {
    id,
    createdAt: new Date().toISOString(),
    size: stat.size,
    file: path.basename(encPath),
    checksum: crypto.createHash('sha256').update(fs.readFileSync(encPath)).digest('hex'),
    ...extra,
  };
  fs.writeFileSync(`${base}.json`, JSON.stringify(manifest, null, 2));
  return manifest;
}

function exportTransferFile(id) {
  const safe = safeId(id);
  const { manifest, filePath } = getBackupFilePath(safe);
  if (!fs.existsSync(filePath)) throw new Error('Backup file not found.');
  const enc = fs.readFileSync(filePath);
  if (manifest?.checksum) {
    const checksum = crypto.createHash('sha256').update(enc).digest('hex');
    if (checksum !== manifest.checksum) {
      throw new Error('Backup checksum mismatch; file may be corrupt.');
    }
  }
  const stored = requireStoredFileKey();
  const sql = decryptBackupBuffer(enc);
  validateSqlBuffer(sql);
  return encryptTransferBuffer(sql, stored.fileKey, stored.hint);
}

function importTransferFile(transferBuffer, suppliedFileKey = '', originalName = '') {
  const stored = readFileKeyRecord();
  const fileKey = String(suppliedFileKey || '').trim() || stored?.fileKey || '';
  if (!fileKey) throw new Error('Enter the File key for this transfer file.');
  const sql = decryptTransferBuffer(transferBuffer, fileKey);
  validateSqlBuffer(sql);
  // A key typed on a new computer is kept for later uploads and exports.
  rememberFileKeyIfEmpty(fileKey, getTransferHint(transferBuffer));
  const name = String(originalName || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 200);
  return writeLocalBackup(sql, { source: 'transfer', originalName: name || undefined });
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
  } catch {
    throw new Error('Backup decryption failed: this file is damaged or was made on another computer. Use Save transfer file on the original computer, then Restore from file here with its file key.');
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
  const mysqlBin = resolveMysqlBin('mysql');
  if (!mysqlBin) {
    throw new Error('MySQL client (mysql.exe) was not found. Set MYSQLDUMP_PATH in the configuration file to the full path of mysqldump.exe, or reinstall the app.');
  }
  await runMysqlImport(mysqlBin, [
    `--host=${host}`,
    `--port=${port}`,
    `--user=${user}`,
    '--default-character-set=utf8mb4',
    database,
  ], sql, { MYSQL_PWD: process.env.DB_PASSWORD || '' });

  return { restored: safe, safetyBackup: safetyManifest };
}

// Cloud backups uploaded by this build are transfer files (HRISBK1) locked
// with an administrator-chosen file key, so another computer can retrieve
// them. Files uploaded before that change are machine-key encrypted and can
// only be opened on the computer that created them.
function isTransferBuffer(buffer) {
  return Buffer.isBuffer(buffer)
    && buffer.length >= 7
    && (buffer.subarray(0, 7).equals(TRANSFER_MAGIC) || buffer.subarray(0, 7).equals(TRANSFER_MAGIC_V1));
}

function decodeCloudBackupBuffer(buffer, fileKey) {
  if (isTransferBuffer(buffer)) return decryptTransferBuffer(buffer, fileKey);
  try {
    return decryptBackupBuffer(buffer);
  } catch {
    throw new Error('This cloud backup was made by an older version and can only be retrieved on the computer that created it.');
  }
}

async function retrieveCloudBackup(fileId, suppliedFileKey = '', hint = '') {
  const id = String(fileId || '').trim();
  if (!id) throw new Error('Backup id is required.');
  const stored = readFileKeyRecord();
  const fileKey = String(suppliedFileKey || '').trim() || stored?.fileKey || '';
  if (!fileKey) throw new Error('Enter the File key for this cloud backup.');
  const enc = await driveServiceDownload(id);
  // Validate before persisting so a corrupt/tampered cloud file never lands
  // in local backups.
  const sql = decodeCloudBackupBuffer(enc, fileKey);
  validateSqlBuffer(sql);
  rememberFileKeyIfEmpty(fileKey, hint);

  // Save the decoded dump as a normal local backup (machine-key encrypted).
  // Writing the downloaded transfer file as-is would later fail local restore
  // with "Backup decryption failed" because restore expects the local format.
  return writeLocalBackup(sql, {
    source: 'cloud',
    cloudFileId: id,
  });
}

// Upload one local backup as a portable transfer file. The saved File key
// encrypts it and the optional hint is stored in the Drive description.
async function uploadBackupToCloud(id, { auto = false } = {}) {
  const buffer = exportTransferFile(id);
  const fileName = `${id}.hrisbackup`;
  const { hint } = getFileKeyStatus();
  const driveService = require('./driveService');
  return driveService.uploadBackupBuffer(buffer, fileName, hint, { auto });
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
  decodeCloudBackupBuffer,
  restoreLocalBackup,
  retrieveCloudBackup,
  exportTransferFile,
  uploadBackupToCloud,
  importTransferFile,
  encryptTransferBuffer,
  decryptTransferBuffer,
  getTransferHint,
  getFileKeyStatus,
  saveFileKey,
  resolveMysqlBin,
  BACKUP_DIR,
};