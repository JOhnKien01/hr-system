const fs = require('node:fs');
const path = require('node:path');

// Load backend/.env.local relative to this file, so `node backend/server.js`
// behaves the same as starting from inside backend/. The installed app points
// ENV_FILE at C:\ProgramData\HRIS\config\.env.
const envFile = path.resolve(__dirname, process.env.ENV_FILE || '.env.local');
require('dotenv').config({ path: envFile, override: true });

// NSSM opens backend-out.log / backend-err.log in append mode, so without this
// every restart would carry the old run's lines. Empty them now (before any
// startup message) so the logs show only this run.
try {
  if (process.env.LOG_FILE) {
    const logDir = path.dirname(path.resolve(__dirname, process.env.LOG_FILE));
    for (const name of ['backend-out.log', 'backend-err.log']) {
      const file = path.join(logDir, name);
      if (fs.existsSync(file)) fs.truncateSync(file, 0);
    }
  }
} catch {
  // A locked log file must never stop the backend from starting.
}

// Preflight the configuration before any other module loads. Without this, a
// missing or half-written env file surfaced as an obscure crash (a module-load
// stack trace for SESSION_SECRET) or as MySQL's "Access denied for user
// ''@'localhost'" when the DB_* keys were empty. Both leave the Windows service
// in a restart loop and tell the operator nothing. One line in
// backend-err.log names the file and the key instead.
function failStartup(message) {
  console.error(`[server] ${message}`);
  process.exit(1);
}
if (!fs.existsSync(envFile)) {
  failStartup(`Configuration file not found: ${envFile}. Run the setup again to generate it, or set ENV_FILE to the file that holds the settings.`);
}
for (const key of ['SESSION_SECRET', 'DB_HOST', 'DB_NAME', 'DB_USER']) {
  const value = process.env[key];
  if (!value || /^__[A-Z0-9_]+__$/.test(value)) {
    failStartup(`Required setting ${key} is missing or still a placeholder in ${envFile}. Run the setup again, or set ${key} in that file and restart HRIS-Backend.`);
  }
}

// PH network ISP block workaround (opt-in): override the process-wide DNS
// resolution with public resolvers. This is a blunt instrument that affects
// every socket the process makes, so it only applies when explicitly enabled.
if (process.env.FORCE_PUBLIC_DNS === '1') {
  const dns = require('dns');
  dns.setServers((process.env.PUBLIC_DNS || '1.1.1.1,8.8.8.8').split(','));
}

// Log unhandled rejections with full context, then exit so the process
// manager (PM2/systemd) restarts the server instead of silently running
// in a degraded state (audit #36: 'log and continue' masked real bugs).
process.on('unhandledRejection', (reason) => {
  const { createLogger } = require('./utils/logger');
  createLogger('process').error('unhandled_rejection', {
    error: reason instanceof Error ? { message: reason.message, stack: reason.stack } : String(reason),
  });
  console.error('[server] unhandled rejection (logged, exiting):', reason);
  process.exit(1);
});

async function start() {
  const { testConnection } = require('./config/db');
  const { runPendingMigrations } = require('./utils/autoMigrate');

  // Apply any pending database migrations before serving, so an updated
  // build (new schema) is self-healing on startup instead of requiring a
  // manual migration step.
  try {
    await runPendingMigrations();
  } catch (err) {
    console.error('[server] auto-migration failed; aborting startup:', err?.message || err);
    process.exit(1);
  }

  testConnection();
  const app = require('./app');
  const { attachRealtime } = require('./utils/realtime');
  const { startContractSeparationScheduler } = require('./utils/contractSeparationJob');
  const { startMandatoryRetirementScheduler } = require('./utils/mandatoryRetirementJob');
  const { startBirthdayReminderScheduler } = require('./utils/birthdayNotificationJob');
  const { startOptionalRetirementNotificationScheduler } = require('./utils/optionalRetirementNotificationJob');
  const { startSuspensionEndNotificationScheduler } = require('./utils/suspensionEndNotificationJob');
  const { startContractEndNotificationScheduler } = require('./utils/contractEndNotificationJob');
  const { startLeaveAccrualScheduler } = require('./utils/leaveAccrualJob');
  const { startHrMaintenanceCleanupScheduler } = require('./utils/hrMaintenanceCleanupJob');
  const { startBackupScheduleScheduler } = require('./utils/backupScheduleJob');
  const hrMaintenanceService = require('./services/hrMaintenanceService');

  const PORT = process.env.PORT;

  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is Online and listening on port ${PORT}`);

    startContractSeparationScheduler();
    startMandatoryRetirementScheduler();
    startBirthdayReminderScheduler();
    startOptionalRetirementNotificationScheduler();
    startSuspensionEndNotificationScheduler();
    startContractEndNotificationScheduler();
    startLeaveAccrualScheduler();
    startHrMaintenanceCleanupScheduler();
    startBackupScheduleScheduler();

    hrMaintenanceService.runAllChecks({ triggeredBy: 'startup' }).catch(err => {
      console.error('Startup maintenance check failed:', err);
    });
  });
  attachRealtime(httpServer);
}

start().catch((err) => {
  console.error('[server] startup failed:', err);
  process.exit(1);
});
