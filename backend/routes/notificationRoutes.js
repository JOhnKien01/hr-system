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
router.post('/notifications/maintenance/trigger', notificationController.triggerMaintenance);

module.exports = router;
