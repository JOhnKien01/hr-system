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
<<<<<<< HEAD
} = require('../middleware/validators');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { requirePermission } = require('../middleware/permissions');
=======
  positionCreateRules,
} = require('../middleware/validators');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { requirePermission, requireAdmin } = require('../middleware/permissions');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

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

<<<<<<< HEAD
=======
// Create a new plantilla item. ADMIN ONLY by product decision (2026-12-08):
// every role's default permission set grants plantilla.create, so the role
// check is explicit here instead of delegated to a per-user override. The
// session guard comes from router.use above; no request/approval workflow is
// introduced — the row is written directly, like the editor's update.
router.post(
  '/positions',
  requireAdmin,
  positionCreateRules,
  handleValidationErrors,
  requirePasscodeForDestructiveAction,
  positionHistoryController.createPosition
);

// Form options for the create modal (no plantilla row exists yet, so the
// /positions/:plantillaId/edit endpoint cannot be used for this).
router.get(
  '/positions/options',
  requirePermission('plantilla', 'view'),
  positionHistoryController.getPositionCreateOptions
);

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
router.put(
  '/positions/:plantillaId',
  requirePermission('plantilla', 'edit'),
  positionUpdateRules,
  handleValidationErrors,
  requirePasscodeForDestructiveAction,
  positionHistoryController.updatePosition
);

<<<<<<< HEAD
=======
// Admin-only cleanup of a plantilla item that nothing references yet. The row
// is refused while an employee, service record or manual holder points at it,
// and the passcode is re-verified server-side like every destructive action.
router.delete(
  '/positions/:plantillaId',
  requireAdmin,
  plantillaIdParams,
  handleValidationErrors,
  requirePasscodeForDestructiveAction,
  positionHistoryController.deletePosition
);

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
