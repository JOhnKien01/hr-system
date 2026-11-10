const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();
const activityLogController = require('../controllers/activityLogController');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');

// The History page reads the audit trail (who changed what) — signed-in only.
router.use(requireSession);

// Purging the audit trail is irreversible and re-verifies the Security
// Passcode. Like the Trash Bin purge, a wrong passcode here is a real guess,
// so the bucket is per user (the office LAN shares one public IP).
const purgePasscodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?.id ?? 'anonymous'),
  message: { error: 'Too many Security Passcode attempts. Please wait 15 minutes and try again.' },
});

// History page feed (merged audit_log + system_log events).
router.get('/activity-logs', activityLogController.getActivityLogs);

// Client-reported system events (e.g. logins from mock auth).
router.post('/system-logs', activityLogController.createSystemLog);

// History cleanup
router.post('/activity-logs/preview', activityLogController.previewHistoryCleanup);
router.post(
  '/activity-logs/purge',
  purgePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  activityLogController.purgeHistory
);

module.exports = router;
