// Daily automatic backup: creates one local backup at the configured
// Philippine time, optionally uploads a portable transfer file to Google Drive,
// and prunes old automatic backups by count. Manual backups are never pruned.
// Settings and the last run record live in the existing app_state table.

const fs = require('node:fs');
const path = require('node:path');
const { createLogger, formatError } = require('./logger');
const backupService = require('./backupService');
const driveService = require('./driveService');

const log = createLogger('backup-schedule');

// Stored next to `.file-key` in BACKUP_DIR, outside the SQL dump, so restoring
// an old database backup cannot reset this computer's schedule.
const SCHEDULE_FILE = path.join(backupService.BACKUP_DIR, '.backup-schedule');
const DEFAULT_INTERVAL_MS = 60 * 1000;
const PH_OFFSET_MS = 8 * 60 * 60 * 1000;
const MAX_KEEP = 365;
const MAX_MESSAGE_CHARS = 80;

const DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  time: '02:00',
  uploadCloud: false,
  keepLocal: 14,
  keepCloud: 14,
});

let timer = null;
let running = false;

function toBoolean(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function normalizeKeep(value, fallback, label) {
  if (value === undefined || value === null || value === '') return fallback;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 0 || count > MAX_KEEP) {
    throw new Error(`${label} must be a whole number from 0 to ${MAX_KEEP} (0 keeps all).`);
  }
  return count;
}

function normalizeScheduleSettings(input = {}) {
  const raw = input && typeof input === 'object' ? input : {};
  const time = String(raw.time ?? DEFAULT_SETTINGS.time).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Backup time must be a valid time in HH:MM format (24-hour).');
  }
  return {
    enabled: toBoolean(raw.enabled),
    time,
    uploadCloud: toBoolean(raw.uploadCloud),
    keepLocal: normalizeKeep(raw.keepLocal, DEFAULT_SETTINGS.keepLocal, 'Local backups to keep'),
    keepCloud: normalizeKeep(raw.keepCloud, DEFAULT_SETTINGS.keepCloud, 'Cloud backups to keep'),
  };
}

function readScheduleStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(SCHEDULE_FILE, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeScheduleStore(store) {
  fs.mkdirSync(backupService.BACKUP_DIR, { recursive: true });
  fs.writeFileSync(SCHEDULE_FILE, JSON.stringify(store, null, 2));
}

async function loadBackupSchedule() {
  const raw = readScheduleStore();
  if (!raw.settings) return { ...DEFAULT_SETTINGS };
  try {
    return normalizeScheduleSettings(raw.settings);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function saveBackupSchedule(input) {
  const settings = normalizeScheduleSettings(input);
  const store = readScheduleStore();
  writeScheduleStore({ ...store, settings });
  return settings;
}

function normalizeLastRun(raw) {
  if (!raw || typeof raw !== 'object' || !raw.date) return null;
  return {
    date: String(raw.date),
    at: raw.at ? String(raw.at) : null,
    status: String(raw.status || 'success'),
    backupId: raw.backupId ? String(raw.backupId) : null,
    cloudUploaded: Boolean(raw.cloudUploaded),
    message: raw.message ? String(raw.message) : '',
  };
}

function philippineClock(now = new Date()) {
  const shifted = new Date(new Date(now).getTime() + PH_OFFSET_MS);
  const date = shifted.toISOString().slice(0, 10);
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const time = `${String(shifted.getUTCHours()).padStart(2, '0')}:${String(shifted.getUTCMinutes()).padStart(2, '0')}`;
  return { date, minutes, time };
}

// Daily at the configured local time. If the service was off at that time,
// the next check after the scheduled time runs the missed backup once.
function isBackupDue(settings, lastRun, now = new Date()) {
  if (!settings || !settings.enabled) return false;
  const clock = philippineClock(now);
  if (lastRun && lastRun.date === clock.date) return false;
  const [hours, minutes] = String(settings.time || '').split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return false;
  return clock.minutes >= hours * 60 + minutes;
}

function makeRunRecord({ now = new Date(), status, backupId = null, cloudUploaded = false, message = '' } = {}) {
  return {
    date: philippineClock(now).date,
    at: new Date(now).toISOString(),
    status: status || 'success',
    backupId: backupId || null,
    cloudUploaded: Boolean(cloudUploaded),
    message: String(message || '').slice(0, MAX_MESSAGE_CHARS),
  };
}

async function loadLastRun() {
  return normalizeLastRun(readScheduleStore().lastRun);
}

async function saveLastRun(run) {
  const record = makeRunRecord(run);
  const store = readScheduleStore();
  writeScheduleStore({ ...store, lastRun: record });
  return record;
}

// Only automatic backups are pruned. Manual backups (auto !== true) stay.
function pruneLocalAutoBackups({
  keep,
  listBackups = backupService.listBackups,
  deleteBackup = backupService.deleteBackup,
  logger = log,
} = {}) {
  if (!keep || keep <= 0) return { deleted: 0 };
  let manifests;
  try {
    manifests = (listBackups() || []).filter((item) => item && item.auto === true);
  } catch (err) {
    logger.warn('backup_schedule_prune_local_list_failed', { error: formatError(err) });
    return { deleted: 0 };
  }
  manifests.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  let deleted = 0;
  for (const manifest of manifests.slice(keep)) {
    try {
      deleteBackup(manifest.id);
      deleted += 1;
    } catch (err) {
      logger.warn('backup_schedule_prune_local_failed', {
        backupId: manifest.id,
        error: formatError(err),
      });
    }
  }
  return { deleted };
}

// Drive files uploaded by the automatic job carry appProperties.hrisAutoBackup.
// Old or manually uploaded cloud backups are left alone.
async function pruneCloudAutoBackups({
  keep,
  drive = driveService,
  logger = log,
} = {}) {
  if (!keep || keep <= 0) return { deleted: 0 };
  let files;
  try {
    files = await drive.listCloudBackups();
  } catch (err) {
    logger.warn('backup_schedule_prune_cloud_list_failed', { error: formatError(err) });
    return { deleted: 0 };
  }
  const autoFiles = (files || [])
    .filter((file) => file && file.appProperties && file.appProperties.hrisAutoBackup === 'true')
    .sort((a, b) => String(b.createdTime || '').localeCompare(String(a.createdTime || '')));
  let deleted = 0;
  for (const file of autoFiles.slice(keep)) {
    try {
      await drive.deleteCloudBackup(file.id);
      deleted += 1;
    } catch (err) {
      logger.warn('backup_schedule_prune_cloud_failed', {
        fileId: file.id,
        error: formatError(err),
      });
    }
  }
  return { deleted };
}

async function runBackupScheduleJob({
  triggeredBy = 'schedule',
  now = new Date(),
  force = false,
  deps = {},
} = {}) {
  const logger = deps.logger || log;
  const loadSettings = deps.loadSchedule || (() => loadBackupSchedule());
  const loadLast = deps.loadLastRun || (() => loadLastRun());
  const saveRun = deps.saveLastRun || ((run) => saveLastRun(run));
  const createBackup = deps.createBackup || backupService.createBackup;
  const listBackups = deps.listBackups || backupService.listBackups;
  const deleteBackup = deps.deleteBackup || backupService.deleteBackup;
  const uploadCloud = deps.uploadBackupToCloud || backupService.uploadBackupToCloud;
  const getFileKeyStatus = deps.getFileKeyStatus || backupService.getFileKeyStatus;
  const drive = deps.driveService || driveService;

  let settings;
  try {
    settings = normalizeScheduleSettings(await loadSettings());
  } catch (err) {
    logger.error('backup_schedule_settings_unavailable', { error: formatError(err) });
    return { skipped: true, reason: 'settings_unavailable' };
  }
  if (!settings.enabled) return { skipped: true, reason: 'disabled' };

  if (!force) {
    let lastRun = null;
    try {
      lastRun = await loadLast();
    } catch (err) {
      logger.warn('backup_schedule_last_run_unavailable', { error: formatError(err) });
    }
    if (!isBackupDue(settings, lastRun, now)) return { skipped: true, reason: 'not_due' };
  }

  let manifest;
  try {
    manifest = await createBackup({ auto: true });
  } catch (err) {
    const run = makeRunRecord({
      now,
      status: 'failed',
      message: `Backup failed: ${err?.message || 'unknown error.'}`,
    });
    try {
      await saveRun(run);
    } catch (saveErr) {
      logger.error('backup_schedule_last_run_save_failed', { error: formatError(saveErr) });
    }
    logger.error('backup_schedule_backup_failed', { triggeredBy, error: formatError(err) });
    return { skipped: false, ...run };
  }

  let cloudUploaded = false;
  let message = '';
  if (settings.uploadCloud) {
    if (!getFileKeyStatus().configured) {
      message = 'Backup File key is not set; cloud upload skipped.';
    } else if (!drive.isConfigured()) {
      message = 'Google Drive is not configured; cloud upload skipped.';
    } else if (!drive.isConnected()) {
      message = 'Google Drive is not connected; cloud upload skipped.';
    } else {
      try {
        await uploadCloud(manifest.id, { auto: true });
        cloudUploaded = true;
      } catch (err) {
        message = `Cloud upload failed: ${err?.message || 'unknown error.'}`;
        logger.error('backup_schedule_cloud_upload_failed', {
          backupId: manifest.id,
          error: formatError(err),
        });
      }
    }
  }

  try {
    const localPruned = pruneLocalAutoBackups({
      keep: settings.keepLocal,
      listBackups,
      deleteBackup,
      logger,
    });
    if (localPruned.deleted) {
      logger.info('backup_schedule_pruned_local', { deleted: localPruned.deleted });
    }
  } catch (err) {
    logger.warn('backup_schedule_prune_local_error', { error: formatError(err) });
  }

  if (cloudUploaded) {
    try {
      const cloudPruned = await pruneCloudAutoBackups({
        keep: settings.keepCloud,
        drive,
        logger,
      });
      if (cloudPruned.deleted) {
        logger.info('backup_schedule_pruned_cloud', { deleted: cloudPruned.deleted });
      }
    } catch (err) {
      logger.warn('backup_schedule_prune_cloud_error', { error: formatError(err) });
    }
  }

  const status = settings.uploadCloud && !cloudUploaded ? 'partial' : 'success';
  const run = makeRunRecord({
    now,
    status,
    backupId: manifest.id,
    cloudUploaded,
    message,
  });
  try {
    await saveRun(run);
  } catch (err) {
    logger.error('backup_schedule_last_run_save_failed', { error: formatError(err) });
  }
  logger.info('backup_schedule_run', {
    triggeredBy,
    status,
    backupId: manifest.id,
    cloudUploaded,
    message,
  });
  return { skipped: false, ...run };
}

function startBackupScheduleScheduler({
  intervalMs = Number(process.env.BACKUP_SCHEDULE_CHECK_MS) || DEFAULT_INTERVAL_MS,
  logger = log,
} = {}) {
  if (timer) return timer;
  const tick = () => {
    if (running) return;
    running = true;
    runBackupScheduleJob({ triggeredBy: 'schedule' })
      .catch((err) => logger.error('backup_schedule_tick_failed', { error: formatError(err) }))
      .finally(() => { running = false; });
  };
  tick();
  timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  logger.info('backup_schedule_scheduler_started', { intervalMs });
  return timer;
}

function stopBackupScheduleScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = {
  DEFAULT_SETTINGS,
  SCHEDULE_FILE,
  normalizeScheduleSettings,
  loadBackupSchedule,
  saveBackupSchedule,
  loadLastRun,
  saveLastRun,
  philippineClock,
  isBackupDue,
  pruneLocalAutoBackups,
  pruneCloudAutoBackups,
  runBackupScheduleJob,
  startBackupScheduleScheduler,
  stopBackupScheduleScheduler,
};
