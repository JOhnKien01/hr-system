const express = require('express');
const router = express.Router();
const positionHistoryController = require('../controllers/positionHistoryController');
const handleValidationErrors = require('../middleware/validate');
const {
  plantillaIdParams,
  positionHistoryQueryRules,
  manualHolderIdParams,
  positionManualHolderRules,
  positionUpdateRules,
} = require('../middleware/validators');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { requirePermission } = require('../middleware/permissions');

// Position Title History reads plantilla items, holders and service records —
// personnel data — so the whole router requires a signed-in session, exactly
// like the employee router.
router.use(requireSession);
// Permission enforcement is now declared per-route (explicit guards).

// Listing + summary cards + search/filter (one request, no per-row queries).
router.get(
  '/positions/history',
  requirePermission('plantilla', 'view'),
  positionHistoryQueryRules,
  handleValidationErrors,
  positionHistoryController.getPositionHistoryList
);

// One plantilla item's dedicated history page.
router.get(
  '/positions/history/:plantillaId',
  requirePermission('plantilla', 'view'),
  plantillaIdParams,
  handleValidationErrors,
  positionHistoryController.getPositionHistoryDetail
);

// Direct edit of the existing plantilla row. Both routes are session-gated by
// router.use above; no request/approval workflow or new entity is introduced.
router.get(
  '/positions/:plantillaId/edit',
  requirePermission('plantilla', 'view'),
  plantillaIdParams,
  handleValidationErrors,
  positionHistoryController.getPositionForEdit
);

router.put(
  '/positions/:plantillaId',
  requirePermission('plantilla', 'edit'),
  positionUpdateRules,
  handleValidationErrors,
  requirePasscodeForDestructiveAction,
  positionHistoryController.updatePosition
);

// Manually entered PREVIOUS holders only. These routes can never touch an
// employee, a service record, or the automatically detected current holder.
router.post(
  '/positions/history/:plantillaId/manual-holders',
  requirePermission('plantilla', 'manualHolderCreate'),
  positionManualHolderRules,
  handleValidationErrors,
  positionHistoryController.createManualHolder
);

router.put(
  '/positions/history/:plantillaId/manual-holders/:manualId',
  requirePermission('plantilla', 'manualHolderEdit'),
  [...positionManualHolderRules, ...manualHolderIdParams],
  handleValidationErrors,
  positionHistoryController.updateManualHolder
);

router.delete(
  '/positions/history/:plantillaId/manual-holders/:manualId',
  requirePermission('plantilla', 'manualHolderDelete'),
  [...plantillaIdParams, ...manualHolderIdParams],
  handleValidationErrors,
  positionHistoryController.deleteManualHolder
);

module.exports = router;
