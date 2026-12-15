const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Keep schedule storage isolated from the repo storage directory.
const TEMP_BACKUP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hris-schedule-test-'));
process.env.BACKUP_DIR = TEMP_BACKUP_DIR;
process.env.BACKUP_ENCRYPTION_KEY = require('node:crypto').randomBytes(32).toString('base64');
test.after(() => fs.rmSync(TEMP_BACKUP_DIR, { recursive: true, force: true }));

const {
  normalizeScheduleSettings,
  loadBackupSchedule,
  saveBackupSchedule,
  loadLastRun,
  saveLastRun,
  SCHEDULE_FILE,
  philippineClock,
  isBackupDue,
  pruneLocalAutoBackups,
  pruneCloudAutoBackups,
  runBackupScheduleJob,
} = require('../utils/backupScheduleJob');

const quietLogger = { info() {}, warn() {}, error() {} };

test('schedule settings default safely and reject bad time or counts', () => {
  assert.deepEqual(normalizeScheduleSettings({}), {
    enabled: false,
    time: '02:00',
    uploadCloud: false,
    keepLocal: 14,
    keepCloud: 14,
  });
  assert.deepEqual(
    normalizeScheduleSettings({ enabled: true, time: '23:45', uploadCloud: true, keepLocal: 7, keepCloud: 0 }),
    { enabled: true, time: '23:45', uploadCloud: true, keepLocal: 7, keepCloud: 0 }
  );
  assert.throws(() => normalizeScheduleSettings({ time: '25:00' }), /HH:MM/);
  assert.throws(() => normalizeScheduleSettings({ time: '2am' }), /HH:MM/);
  assert.throws(() => normalizeScheduleSettings({ keepLocal: -1 }), /0 to 365/);
  assert.throws(() => normalizeScheduleSettings({ keepCloud: 366 }), /0 to 365/);
});

test('schedule settings and last run are stored in a local file, outside the database dump', async () => {
  assert.equal(path.dirname(SCHEDULE_FILE), TEMP_BACKUP_DIR);
  assert.deepEqual(await loadBackupSchedule(), {
    enabled: false,
    time: '02:00',
    uploadCloud: false,
    keepLocal: 14,
    keepCloud: 14,
  });
  assert.equal(await loadLastRun(), null);

  await saveBackupSchedule({ enabled: true, time: '03:30', uploadCloud: true, keepLocal: 7, keepCloud: 5 });
  assert.deepEqual(await loadBackupSchedule(), {
    enabled: true,
    time: '03:30',
    uploadCloud: true,
    keepLocal: 7,
    keepCloud: 5,
  });

  await saveLastRun({ now: new Date('2026-12-15T18:00:00Z'), status: 'partial', backupId: 'BKP-1', message: 'key missing' });
  const lastRun = await loadLastRun();
  assert.equal(lastRun.date, '2026-12-16');
  assert.equal(lastRun.status, 'partial');
  assert.equal(lastRun.message, 'key missing');
  // Saving a run does not lose the saved schedule.
  assert.equal((await loadBackupSchedule()).enabled, true);
});

test('Philippine clock uses UTC+8 and the daily due check runs once per day', () => {
  assert.deepEqual(philippineClock(new Date('2026-12-15T18:30:00Z')), {
    date: '2026-12-16',
    minutes: 150,
    time: '02:30',
  });

  const settings = { enabled: true, time: '02:00' };
  assert.equal(isBackupDue({ enabled: false, time: '02:00' }, null, new Date('2026-12-15T18:30:00Z')), false);
  assert.equal(isBackupDue(settings, null, new Date('2026-12-15T17:59:00Z')), false);
  assert.equal(isBackupDue(settings, null, new Date('2026-12-15T18:00:00Z')), true);
  assert.equal(isBackupDue(settings, { date: '2026-12-16' }, new Date('2026-12-15T18:30:00Z')), false);
  assert.equal(isBackupDue(settings, { date: '2026-12-15' }, new Date('2026-12-15T18:30:00Z')), true);
});

test('local retention deletes only old automatic backups, never manual ones', () => {
  const deleted = [];
  const manifests = [
    { id: 'auto-1', auto: true, createdAt: '2026-12-10T00:00:00.000Z' },
    { id: 'auto-2', auto: true, createdAt: '2026-12-11T00:00:00.000Z' },
    { id: 'auto-3', auto: true, createdAt: '2026-12-12T00:00:00.000Z' },
    { id: 'manual-1', createdAt: '2026-12-13T00:00:00.000Z' },
  ];
  const result = pruneLocalAutoBackups({
    keep: 2,
    listBackups: () => manifests,
    deleteBackup: (id) => deleted.push(id),
    logger: quietLogger,
  });
  assert.equal(result.deleted, 1);
  assert.deepEqual(deleted, ['auto-1']);

  const allKept = pruneLocalAutoBackups({
    keep: 0,
    listBackups: () => manifests,
    deleteBackup: (id) => deleted.push(id),
    logger: quietLogger,
  });
  assert.equal(allKept.deleted, 0);
});

test('cloud retention deletes only old automatic Drive backups', async () => {
  const deleted = [];
  const files = [
    { id: 'auto-old', createdTime: '2026-12-10T00:00:00.000Z', appProperties: { hrisAutoBackup: 'true' } },
    { id: 'auto-new', createdTime: '2026-12-12T00:00:00.000Z', appProperties: { hrisAutoBackup: 'true' } },
    { id: 'manual', createdTime: '2026-12-13T00:00:00.000Z', appProperties: {} },
  ];
  const result = await pruneCloudAutoBackups({
    keep: 1,
    drive: {
      listCloudBackups: async () => files,
      deleteCloudBackup: async (id) => { deleted.push(id); },
    },
    logger: quietLogger,
  });
  assert.equal(result.deleted, 1);
  assert.deepEqual(deleted, ['auto-old']);
});

test('scheduled run creates an auto backup, saves last run, and skips cloud without a key', async () => {
  const savedRuns = [];
  const createdWith = [];
  const result = await runBackupScheduleJob({
    now: new Date('2026-12-15T18:00:00Z'),
    deps: {
      loadSchedule: async () => ({ enabled: true, time: '02:00', uploadCloud: true, keepLocal: 14, keepCloud: 14 }),
      loadLastRun: async () => null,
      saveLastRun: async (run) => { savedRuns.push(run); return run; },
      createBackup: async (options) => {
        createdWith.push(options);
        return { id: 'BKP-20261216-020000-abcdef', auto: true };
      },
      listBackups: () => [],
      deleteBackup: () => {},
      getFileKeyStatus: () => ({ configured: false, hint: '' }),
      driveService: { isConfigured: () => true, isConnected: () => true },
      uploadBackupToCloud: async () => { throw new Error('should not upload'); },
      logger: quietLogger,
    },
  });
  assert.deepEqual(createdWith, [{ auto: true }]);
  assert.equal(result.skipped, false);
  assert.equal(result.status, 'partial');
  assert.equal(result.cloudUploaded, false);
  assert.equal(result.backupId, 'BKP-20261216-020000-abcdef');
  assert.match(result.message, /Backup File key is not set/);
  assert.equal(savedRuns.length, 1);
});

test('scheduled run uploads with the saved key and prunes old automatic cloud backups', async () => {
  const uploads = [];
  const deletedCloud = [];
  const result = await runBackupScheduleJob({
    now: new Date('2026-12-15T18:00:00Z'),
    deps: {
      loadSchedule: async () => ({ enabled: true, time: '02:00', uploadCloud: true, keepLocal: 1, keepCloud: 1 }),
      loadLastRun: async () => null,
      saveLastRun: async (run) => run,
      createBackup: async () => ({ id: 'BKP-20261216-020000-newone', auto: true }),
      listBackups: () => [
        { id: 'BKP-20261214-020000-older1', auto: true, createdAt: '2026-12-14T00:00:00.000Z' },
        { id: 'BKP-20261215-020000-older2', auto: true, createdAt: '2026-12-15T00:00:00.000Z' },
      ],
      deleteBackup: () => {},
      getFileKeyStatus: () => ({ configured: true, hint: 'office safe' }),
      uploadBackupToCloud: async (id, options) => { uploads.push({ id, options }); return {}; },
      driveService: {
        isConfigured: () => true,
        isConnected: () => true,
        listCloudBackups: async () => [
          { id: 'cloud-old', createdTime: '2026-12-13T00:00:00.000Z', appProperties: { hrisAutoBackup: 'true' } },
          { id: 'cloud-new', createdTime: '2026-12-15T00:00:00.000Z', appProperties: { hrisAutoBackup: 'true' } },
          { id: 'cloud-manual', createdTime: '2026-12-16T00:00:00.000Z', appProperties: {} },
        ],
        deleteCloudBackup: async (id) => { deletedCloud.push(id); },
      },
      logger: quietLogger,
    },
  });
  assert.equal(result.skipped, false);
  assert.equal(result.status, 'success');
  assert.equal(result.cloudUploaded, true);
  assert.deepEqual(uploads, [{ id: 'BKP-20261216-020000-newone', options: { auto: true } }]);
  assert.deepEqual(deletedCloud, ['cloud-old']);
});

test('scheduled run does nothing before the configured time and records local failure', async () => {
  let createCalled = 0;
  const notDue = await runBackupScheduleJob({
    now: new Date('2026-12-15T17:00:00Z'),
    deps: {
      loadSchedule: async () => ({ enabled: true, time: '02:00', uploadCloud: false, keepLocal: 14, keepCloud: 14 }),
      loadLastRun: async () => null,
      createBackup: async () => { createCalled += 1; return { id: 'x' }; },
      logger: quietLogger,
    },
  });
  assert.equal(notDue.skipped, true);
  assert.equal(notDue.reason, 'not_due');
  assert.equal(createCalled, 0);

  const failedRuns = [];
  const failed = await runBackupScheduleJob({
    now: new Date('2026-12-15T18:00:00Z'),
    deps: {
      loadSchedule: async () => ({ enabled: true, time: '02:00', uploadCloud: false, keepLocal: 14, keepCloud: 14 }),
      loadLastRun: async () => null,
      saveLastRun: async (run) => { failedRuns.push(run); return run; },
      createBackup: async () => { throw new Error('mysqldump missing'); },
      logger: quietLogger,
    },
  });
  assert.equal(failed.skipped, false);
  assert.equal(failed.status, 'failed');
  assert.match(failed.message, /mysqldump missing/);
  assert.equal(failedRuns.length, 1);
});
