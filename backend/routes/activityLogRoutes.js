const express = require('express');
const router = express.Router();
const activityLogController = require('../controllers/activityLogController');
const { requireSession } = require('../middleware/auth');

// The History page reads the audit trail (who changed what) — signed-in only.
router.use(requireSession);

// History page feed (merged audit_log + system_log events).
router.get('/activity-logs', activityLogController.getActivityLogs);

// Client-reported system events (e.g. logins from mock auth).
router.post('/system-logs', activityLogController.createSystemLog);

// History cleanup
router.post('/activity-logs/preview', activityLogController.previewHistoryCleanup);
router.post('/activity-logs/purge', activityLogController.purgeHistory);

module.exports = router;
