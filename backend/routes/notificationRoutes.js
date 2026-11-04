const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { requireSession } = require('../middleware/auth');

router.use(requireSession);

router.get('/notifications', notificationController.getAllNotifications);
router.get('/notifications/unread-count', notificationController.getUnreadNotificationCount);
router.put('/notifications/:id/read', notificationController.markNotificationAsRead);
router.put('/notifications/mark-all-read', notificationController.markAllNotificationsAsRead);
router.post('/notifications/maintenance/trigger', notificationController.triggerMaintenance);
router.delete('/notifications/:id', notificationController.deleteNotification);

module.exports = router;
