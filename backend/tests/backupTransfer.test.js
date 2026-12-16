const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Keep the local-backup test isolated from the repo storage directory.
const TEMP_BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hris-backup-test-'));
process.env.BACKUP_DIR = TEMP_BACKUP_DIR;
process.env.BACKUP_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');

test.after(() => fs.rmSync(TEMP_BACKUP_DIR, { recursive: true, force: true }));

const {
  importBackupSql,
  exportBackupSql,
  decryptBackupBuffer,
  decodeCloudBackupBuffer,
  retrieveCloudBackup,
  BACKUP_DIR,
} = require('../utils/backupService');
const driveService = require('../utils/driveService');

const SQL = Buffer.from('-- MySQL dump\nCREATE TABLE t (id int);\nINSERT INTO t VALUES (1);\n');

test('a backup file round-trips as plain SQL with no File key', () => {
  const imported = importBackupSql(SQL, 'old-backup.sql');
  assert.equal(imported.source, 'file');
  assert.equal(imported.originalName, 'old-backup.sql');
  const saved = fs.readFileSync(path.join(BACKUP_DIR, imported.file));
  assert.deepEqual(decryptBackupBuffer(saved), SQL);
  assert.deepEqual(exportBackupSql(imported.id), SQL);
  assert.equal(fs.existsSync(path.join(BACKUP_DIR, '.file-key')), false);
});

test('old .hrisbackup transfer files are rejected with a clear message', () => {
  const legacy = Buffer.concat([Buffer.from('HRISBK2'), Buffer.alloc(80, 1)]);
  assert.throws(
    () => importBackupSql(legacy, 'old.hrisbackup'),
    /Older \.hrisbackup transfer files are no longer supported/
  );
});

test('a file that is not a SQL dump is rejected on import', () => {
  assert.throws(
    () => importBackupSql(Buffer.from('not a backup'), 'bad.sql'),
    /does not look like a valid database dump/
  );
});

test('a plain SQL cloud dump opens with no File key', () => {
  assert.deepEqual(decodeCloudBackupBuffer(SQL), SQL);
});

test('a retrieved plain SQL cloud dump saves as a local backup and exports as SQL', async () => {
  const originalDownload = driveService.downloadCloudBackup;
  driveService.downloadCloudBackup = async () => SQL;
  try {
    const manifest = await retrieveCloudBackup('cloud-file-sql');
    assert.equal(manifest.source, 'cloud');
    assert.equal(manifest.cloudFileId, 'cloud-file-sql');
    const saved = fs.readFileSync(path.join(BACKUP_DIR, manifest.file));
    assert.deepEqual(decryptBackupBuffer(saved), SQL);
    assert.deepEqual(exportBackupSql(manifest.id), SQL);
  } finally {
    driveService.downloadCloudBackup = originalDownload;
  }
});

test('an old File-key cloud backup is rejected with a clear message', () => {
  const legacy = Buffer.concat([Buffer.from('HRISBK1'), Buffer.alloc(80, 1)]);
  assert.throws(
    () => decodeCloudBackupBuffer(legacy),
    /needs a File key\. File-key backups are no longer supported/
  );
});

test('an old machine-key cloud file explains it cannot move machines', () => {
  assert.throws(
    () => decodeCloudBackupBuffer(Buffer.alloc(64, 7)),
    /older version and can only be retrieved on the computer that created it/
  );
});
