const crypto = require('node:crypto');
const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { requireSession } = require('../middleware/auth');

// The lifecycle has no permanent delete: archiving preserves the shared event
// record and the recipient's state row. (The former DELETE /notifications/:id
// removed a notification for EVERY recipient and was retired — see the
// 2026-11 notification-center changelog entry.)
router.use(requireSession);

router.get('/notifications', notificationController.getAllNotifications);
router.get('/notifications/unread-count', notificationController.getUnreadNotificationCount);
router.get('/notifications/archived', notificationController.getArchivedNotificationsList);
router.put('/notifications/mark-all-read', notificationController.markAllNotificationsAsRead);
router.put('/notifications/:id/read', notificationController.markNotificationAsRead);
router.put('/notifications/:id/unread', notificationController.markNotificationAsUnread);
router.put('/notifications/:id/archive', notificationController.archiveNotification);
router.put('/notifications/:id/restore', notificationController.restoreNotification);
// Ops-only escape hatch for the maintenance sweep (the sweep also runs on
// startup, and each job has its own scheduler). There is no role system in
// this app, so the endpoint is gated by a server-side token instead and is
// disabled (404) unless MAINTENANCE_TRIGGER_TOKEN is configured. Callers send
// it as `X-Maintenance-Token`; the token is never accepted from the body/query
// so it cannot end up in access logs.
function requireMaintenanceToken(req, res, next) {
  const expected = process.env.MAINTENANCE_TRIGGER_TOKEN || '';
  const provided = req.get('x-maintenance-token') || '';
  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(provided);
  const tokenMatches =
    expected.length > 0 &&
    expectedBuf.length === providedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, providedBuf);
  if (!tokenMatches) {
    return res.status(404).json({ error: 'Not found.' });
  }
  return next();
}

router.post('/notifications/maintenance/trigger', requireMaintenanceToken, notificationController.triggerMaintenance);

module.exports = router;
