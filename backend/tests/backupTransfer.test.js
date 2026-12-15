const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

// Keep the local-backup test isolated from the repo storage directory.
const TEMP_BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hris-backup-test-'));
process.env.BACKUP_DIR = TEMP_BACKUP_DIR;
process.env.BACKUP_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');

test.after(() => fs.rmSync(TEMP_BACKUP_DIR, { recursive: true, force: true }));

const {
  encryptTransferBuffer,
  decryptTransferBuffer,
  getTransferHint,
  getFileKeyStatus,
  saveFileKey,
  exportTransferFile,
  importTransferFile,
  decryptBackupBuffer,
  decodeCloudBackupBuffer,
  retrieveCloudBackup,
  BACKUP_DIR,
} = require('../utils/backupService');
const driveService = require('../utils/driveService');

const SQL = Buffer.from('-- MySQL dump\nCREATE TABLE t (id int);\nINSERT INTO t VALUES (1);\n');
const FILE_KEY = 'correct horse battery';

function clearStoredKey() {
  fs.rmSync(path.join(BACKUP_DIR, '.file-key'), { force: true });
}

function encryptLegacyTransferBuffer(sqlBuffer, fileKey) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(fileKey, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(zlib.gzipSync(sqlBuffer)), cipher.final()]);
  return Buffer.concat([Buffer.from('HRISBK1'), salt, iv, cipher.getAuthTag(), ciphertext]);
}

test('a transfer file round-trips with the same file key and hint', () => {
  const file = encryptTransferBuffer(SQL, FILE_KEY, 'office safe');
  assert.ok(file.subarray(0, 7).equals(Buffer.from('HRISBK2')));
  assert.equal(getTransferHint(file), 'office safe');
  assert.deepEqual(decryptTransferBuffer(file, FILE_KEY), SQL);
});

test('an older HRISBK1 transfer file still opens with its file key', () => {
  const file = encryptLegacyTransferBuffer(SQL, FILE_KEY);
  assert.deepEqual(decryptTransferBuffer(file, FILE_KEY), SQL);
  assert.equal(getTransferHint(file), '');
});

test('a wrong file key is rejected', () => {
  const file = encryptTransferBuffer(SQL, FILE_KEY);
  assert.throws(
    () => decryptTransferBuffer(file, 'wrong horse battery'),
    /Wrong file key or damaged transfer file/
  );
});

test('a short file key is rejected when creating a file', () => {
  assert.throws(() => encryptTransferBuffer(SQL, 'short'), /at least 8 characters/);
});

test('a file that is not a transfer file is rejected', () => {
  assert.throws(
    () => decryptTransferBuffer(Buffer.from('not a backup'), FILE_KEY),
    /not a DOTr HRIS transfer file/
  );
});

test('a truncated transfer file is rejected', () => {
  const file = encryptTransferBuffer(SQL, FILE_KEY);
  assert.throws(
    () => decryptTransferBuffer(file.subarray(0, 20), FILE_KEY),
    /not a DOTr HRIS transfer file/
  );
});

test('a cloud transfer file opens on another installation with its file key', () => {
  const file = encryptTransferBuffer(SQL, FILE_KEY);
  assert.deepEqual(decodeCloudBackupBuffer(file, FILE_KEY), SQL);
});

test('a cloud transfer file rejects a wrong file key', () => {
  const file = encryptTransferBuffer(SQL, FILE_KEY);
  assert.throws(
    () => decodeCloudBackupBuffer(file, 'wrong horse battery'),
    /Wrong file key or damaged transfer file/
  );
});

test('an old machine-key cloud file explains it cannot move machines', () => {
  assert.throws(
    () => decodeCloudBackupBuffer(Buffer.alloc(64, 7), FILE_KEY),
    /older version and can only be retrieved on the computer that created it/
  );
});

test('a retrieved cloud transfer file is saved in local machine-key format and remembers the key', async () => {
  clearStoredKey();
  const originalDownload = driveService.downloadCloudBackup;
  driveService.downloadCloudBackup = async () => encryptTransferBuffer(SQL, FILE_KEY, 'office safe');
  try {
    const manifest = await retrieveCloudBackup('cloud-file-1', FILE_KEY, 'office safe');
    assert.equal(manifest.source, 'cloud');
    assert.equal(manifest.cloudFileId, 'cloud-file-1');
    const saved = fs.readFileSync(path.join(BACKUP_DIR, manifest.file));
    assert.ok(!saved.subarray(0, 7).equals(Buffer.from('HRISBK1')));
    assert.deepEqual(decryptBackupBuffer(saved), SQL);
    const status = getFileKeyStatus();
    assert.equal(status.configured, true);
    assert.equal(status.hint, 'office safe');
  } finally {
    driveService.downloadCloudBackup = originalDownload;
  }
});

test('one saved File key is stored encrypted and reused for transfer import and export', () => {
  clearStoredKey();
  const status = saveFileKey('office safe key 2026', 'office safe');
  assert.equal(status.configured, true);
  assert.equal(status.hint, 'office safe');

  const rawRecord = fs.readFileSync(path.join(BACKUP_DIR, '.file-key'), 'utf8');
  assert.ok(!rawRecord.includes('office safe key 2026'));

  const file = encryptTransferBuffer(SQL, 'office safe key 2026', 'office safe');
  const imported = importTransferFile(file, '');
  assert.equal(imported.source, 'transfer');

  const exported = exportTransferFile(imported.id);
  assert.ok(exported.subarray(0, 7).equals(Buffer.from('HRISBK2')));
  assert.equal(getTransferHint(exported), 'office safe');
  assert.deepEqual(decryptTransferBuffer(exported, 'office safe key 2026'), SQL);
});

test('importing on a new computer saves the typed key, and export needs a saved key', () => {
  clearStoredKey();
  const file = encryptTransferBuffer(SQL, FILE_KEY, 'old office');
  const imported = importTransferFile(file, FILE_KEY);
  assert.equal(imported.source, 'transfer');
  const status = getFileKeyStatus();
  assert.equal(status.configured, true);
  assert.equal(status.hint, 'old office');

  clearStoredKey();
  assert.throws(() => exportTransferFile(imported.id), /Set a Backup File key first/);
});
