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
    throw new Error('BACKUP_ENCRYPTION_KEY is not set in the selected env file.');
  }
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be a 32-byte key encoded as base64.');
  }
  return key;
}

function cancelledError() {
  const err = new Error('Backup cancelled.');
  err.code = 'backup_cancelled';
  return err;
}

function killProcessTree(proc) {
  if (!proc || proc.killed) return;
  if (process.platform === 'win32' && proc.pid) {
    try {
      const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      killer.on('error', () => { try { proc.kill(); } catch { /* ignore */ } });
    } catch {
      try { proc.kill(); } catch { /* ignore */ }
    }
    return;
  }
  try { proc.kill('SIGTERM'); } catch { /* ignore */ }
}

function runCommand(command, args, env = {}, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancelledError());
      return;
    }
    const shellCommand = /\s/.test(command) ? `"${command}"` : command;
    const proc = spawn(shellCommand, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: /\s/.test(command),
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve(value);
    };
    const onAbort = () => {
      killProcessTree(proc);
      finish(cancelledError());
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.stderr.on('data', (chunk) => { stderr += chunk; });
    proc.on('error', (err) => finish(err));
    proc.on('close', (code) => {
      if (signal?.aborted) return finish(cancelledError());
      if (code === 0) finish(null, { stdout, stderr });
      else finish(new Error(`${command} exited with code ${code}: ${stderr || stdout}`));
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
  if (options?.signal?.aborted) throw cancelledError();
  ensureBackupDir();
  // Check the key before the dump. A dump can take minutes on a remote
  // database, and failing after it wastes that time and leaves temp files.
  const key = getBackupKey();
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
  try {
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
    ], { MYSQL_PWD: process.env.DB_PASSWORD || '' }, options?.signal || null);

    const raw = fs.readFileSync(sqlPath);
    const gz = zlib.gzipSync(raw);
    fs.writeFileSync(gzPath, gz);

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

    return manifest;
  } finally {
    // A failed dump or encryption must not leave raw or gzipped dumps behind.
    for (const p of [sqlPath, gzPath]) {
      try { fs.unlinkSync(p); } catch { /* ignore */ }
    }
  }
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
  // A configured tool that lives in an XAMPP/MariaDB folder cannot talk to the
  // MySQL 8 server the app uses (it lacks the caching_sha2_password plugin),
  // so never trust it blindly. Prefer any real MySQL installation instead.
  const isForeignTool = (p) => /xampp|mariadb/i.test(String(p || ''));
  if (configured) {
    if (tool === 'mysqldump' && isExistingFile(configured) && !isForeignTool(configured)) {
      return configured;
    }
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

  // Prefer a real MySQL tool over an XAMPP/MariaDB one: the foreign client
  // cannot authenticate against the MySQL 8 server (caching_sha2_password).
  let fallback = null;
  for (const dir of dirs) {
    const candidate = path.join(dir, fileName);
    if (!isExistingFile(candidate)) continue;
    if (/xampp|mariadb/i.test(candidate)) {
      if (!fallback) fallback = candidate;
      continue;
    }
    return candidate;
  }
  return fallback;
}

// ── Backup files (move data to another computer) ────────────────────────────
// Backup files are plain MySQL dump files (.sql). No File key is used.
// Local backups stay encrypted at rest with the computer's internal
// BACKUP_ENCRYPTION_KEY, which the user never sees or types.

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

function readLocalBackupSql(id) {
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
  const sql = decryptBackupBuffer(enc);
  validateSqlBuffer(sql);
  return sql;
}

function exportBackupSql(id) {
  return readLocalBackupSql(id);
}

function looksLikeLegacyTransferFile(buffer) {
  return Buffer.isBuffer(buffer)
    && buffer.length >= 7
    && /^HRISBK[12]$/.test(buffer.toString('latin1', 0, 7));
}

function importBackupSql(sqlBuffer, originalName = '') {
  if (looksLikeLegacyTransferFile(sqlBuffer)) {
    throw new Error('Older .hrisbackup transfer files are no longer supported. Use a plain .sql backup file.');
  }
  validateSqlBuffer(sqlBuffer);
  const name = String(originalName || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 200);
  return writeLocalBackup(sqlBuffer, { source: 'file', originalName: name || undefined });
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
    throw new Error('Backup decryption failed: this file is damaged or was made on another computer. Save the backup as a .sql file on the original computer, then use Restore from file here.');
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

// A dump keeps the DEFINER of the account that created the triggers, views or
// routines (for example root@localhost). A non-SUPER account cannot recreate
// objects for another definer: MySQL rejects it with ERROR 1227. Removing the
// DEFINER clauses makes the current (application) account the definer.
function stripDefinerClauses(sqlBuffer) {
  const text = sqlBuffer.toString('utf8');
  const cleaned = text
    .replace(/\/\*!50017\s+DEFINER=`[^`]*`@`[^`]*`\s*\*\//gi, '')
    .replace(/\/\*!50013\s+DEFINER=`[^`]*`@`[^`]*`\s+SQL\s+SECURITY\s+DEFINER\s*\*\//gi, '')
    .replace(/DEFINER\s*=\s*`[^`]*`@`[^`]*`/gi, '');
  return Buffer.from(cleaned, 'utf8');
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

// A dump that contains triggers, functions or events is rejected by MySQL with
// ERROR 1419 when binary logging is on and log_bin_trust_function_creators is
// 0: the application user only has rights on its own database, not SUPER.
// Use the setup account recorded in db-settings.json for that one GLOBAL
// setting, then put the old value back after the import.
function readDbSettings() {
  try {
    const envFile = path.resolve(__dirname, '..', process.env.ENV_FILE || '.env.local');
    const settingsPath = path.join(path.dirname(envFile), 'db-settings.json');
    if (!fs.existsSync(settingsPath)) return null;
    return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  } catch {
    return null;
  }
}

async function enableTriggerImport(fallbackHost, fallbackPort) {
  const settings = readDbSettings();
  if (!settings || !settings.User || typeof settings.Password !== 'string') return null;
  const mysql = require('mysql2/promise');
  let connection;
  try {
    connection = await mysql.createConnection({
      host: settings.Host || fallbackHost,
      port: Number(settings.Port || fallbackPort),
      user: String(settings.User),
      password: settings.Password,
    });
    const [rows] = await connection.query(
      'SELECT @@GLOBAL.log_bin AS binlog, @@GLOBAL.log_bin_trust_function_creators AS trust'
    );
    const binlog = Number(rows[0]?.binlog);
    const trust = Number(rows[0]?.trust) ? 1 : 0;
    if (binlog !== 1 || trust === 1) {
      await connection.end().catch(() => {});
      return null;
    }
    await connection.query('SET GLOBAL log_bin_trust_function_creators = 1');
    return { connection, previousTrust: trust };
  } catch {
    if (connection) await connection.end().catch(() => {});
    return null;
  }
}

async function finishTriggerImport(handle) {
  if (!handle) return;
  try {
    await handle.connection.query(
      `SET GLOBAL log_bin_trust_function_creators = ${handle.previousTrust ? 1 : 0}`
    );
  } catch { /* leave the setting if the connection is gone */ }
  await handle.connection.end().catch(() => {});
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
  const trustHandle = await enableTriggerImport(host, port);
  try {
    await runMysqlImport(mysqlBin, [
      `--host=${host}`,
      `--port=${port}`,
      `--user=${user}`,
      '--default-character-set=utf8mb4',
      database,
    ], stripDefinerClauses(sql), { MYSQL_PWD: process.env.DB_PASSWORD || '' });
  } catch (err) {
    if (/1419|log_bin_trust_function_creators|SUPER privilege/i.test(String(err.message || ''))) {
      throw new Error(
        'Restore stopped: the backup contains triggers and this MySQL server has binary logging on. ' +
        'Set log_bin_trust_function_creators=1 on the MySQL server (or run the setup again so it can be set), then try the restore again.'
      );
    }
    throw err;
  } finally {
    await finishTriggerImport(trustHandle);
  }

  return { restored: safe, safetyBackup: safetyManifest };
}

// Cloud backups are plain MySQL dump files (.sql). A pre-transfer
// .sql.gz.enc file is machine-key encrypted and opens only on the computer
// that created it. Old .hrisbackup files needed the removed File key and are
// rejected with a clear message.
function looksLikeSqlDump(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  const head = buffer.toString('utf8', 0, Math.min(buffer.length, 8192));
  return /MySQL dump|CREATE TABLE|INSERT INTO|DROP TABLE/i.test(head);
}

function decodeCloudBackupBuffer(buffer) {
  if (looksLikeLegacyTransferFile(buffer)) {
    throw new Error('This cloud backup was made by an older version and needs a File key. File-key backups are no longer supported. Use a plain .sql cloud backup.');
  }
  if (looksLikeSqlDump(buffer)) return buffer;
  try {
    return decryptBackupBuffer(buffer);
  } catch {
    throw new Error('This cloud backup was made by an older version and can only be retrieved on the computer that created it.');
  }
}

async function retrieveCloudBackup(fileId) {
  const id = String(fileId || '').trim();
  if (!id) throw new Error('Backup id is required.');
  const enc = await driveServiceDownload(id);
  // Validate before persisting so a corrupt/tampered cloud file never lands
  // in local backups.
  const sql = decodeCloudBackupBuffer(enc);
  validateSqlBuffer(sql);

  // Save the decoded dump as a normal local backup (machine-key encrypted).
  // Writing the downloaded dump as-is would later fail local restore with
  // "Backup decryption failed" because restore expects the local format.
  return writeLocalBackup(sql, {
    source: 'cloud',
    cloudFileId: id,
  });
}

// Upload one local backup as a plain MySQL dump (.sql). No key is used,
// so anyone with access to the Google Drive account can read the file.
async function uploadBackupToCloud(id, { auto = false } = {}) {
  const buffer = readLocalBackupSql(id);
  const fileName = `${id}.sql`;
  const driveService = require('./driveService');
  return driveService.uploadBackupBuffer(buffer, fileName, '', { auto });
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
  exportBackupSql,
  uploadBackupToCloud,
  importBackupSql,
  resolveMysqlBin,
  BACKUP_DIR,
};