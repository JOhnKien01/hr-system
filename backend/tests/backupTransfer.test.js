const test = require('node:test');
const assert = require('node:assert/strict');

const {
  encryptTransferBuffer,
  decryptTransferBuffer,
  decodeCloudBackupBuffer,
} = require('../utils/backupService');

const SQL = Buffer.from('-- MySQL dump\nCREATE TABLE t (id int);\nINSERT INTO t VALUES (1);\n');
const PASSPHRASE = 'correct horse battery';

test('a transfer file round-trips with the same passphrase', () => {
  const file = encryptTransferBuffer(SQL, PASSPHRASE);
  assert.ok(file.subarray(0, 7).equals(Buffer.from('HRISBK1')));
  assert.deepEqual(decryptTransferBuffer(file, PASSPHRASE), SQL);
});

test('a wrong passphrase is rejected', () => {
  const file = encryptTransferBuffer(SQL, PASSPHRASE);
  assert.throws(
    () => decryptTransferBuffer(file, 'wrong horse battery'),
    /Wrong passphrase or damaged transfer file/
  );
});

test('a short passphrase is rejected when creating a file', () => {
  assert.throws(() => encryptTransferBuffer(SQL, 'short'), /at least 8 characters/);
});

test('a file that is not a transfer file is rejected', () => {
  assert.throws(
    () => decryptTransferBuffer(Buffer.from('not a backup'), PASSPHRASE),
    /not a DOTr HRIS transfer file/
  );
});

test('a truncated transfer file is rejected', () => {
  const file = encryptTransferBuffer(SQL, PASSPHRASE);
  assert.throws(
    () => decryptTransferBuffer(file.subarray(0, 20), PASSPHRASE),
    /not a DOTr HRIS transfer file/
  );
});

test('a cloud transfer file opens on another installation with its passphrase', () => {
  const file = encryptTransferBuffer(SQL, PASSPHRASE);
  assert.deepEqual(decodeCloudBackupBuffer(file, PASSPHRASE), SQL);
});

test('a cloud transfer file rejects a wrong passphrase', () => {
  const file = encryptTransferBuffer(SQL, PASSPHRASE);
  assert.throws(
    () => decodeCloudBackupBuffer(file, 'wrong horse battery'),
    /Wrong passphrase or damaged transfer file/
  );
});

test('an old machine-key cloud file explains it cannot move machines', () => {
  assert.throws(
    () => decodeCloudBackupBuffer(Buffer.alloc(64, 7), PASSPHRASE),
    /older version and can only be retrieved on the computer that created it/
  );
});
