const express = require('express');
const router = express.Router();
const tagController = require('../controllers/tagController');
const { requireSession } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');

// Shared personnel tags (Plantilla Employee + COS/JO). Every route needs a
// signed-in session; the per-action tags permission gates each operation.
router.use(requireSession);

router.get('/tags', requirePermission('tags', 'view'), tagController.listTags);
router.post('/tags', requirePermission('tags', 'create'), tagController.createTag);
// Assign routes come before the generic /tags/:id routes.
router.post('/tags/:id/assign', requirePermission('tags', 'assign'), tagController.assignTag);
router.delete('/tags/:id/assign', requirePermission('tags', 'assign'), tagController.unassignTag);
router.put('/tags/:id', requirePermission('tags', 'edit'), tagController.updateTag);
router.delete('/tags/:id', requirePermission('tags', 'delete'), tagController.deleteTag);

module.exports = router;
