const express = require('express');
const router = express.Router();
const positionHistoryController = require('../controllers/positionHistoryController');
const handleValidationErrors = require('../middleware/validate');
const {
  plantillaIdParams,
  positionHistoryQueryRules,
} = require('../middleware/validators');
const { requireSession } = require('../middleware/auth');

// Position Title History reads plantilla items, holders and service records —
// personnel data — so the whole router requires a signed-in session, exactly
// like the employee router.
router.use(requireSession);

// Listing + summary cards + search/filter (one request, no per-row queries).
router.get(
  '/positions/history',
  positionHistoryQueryRules,
  handleValidationErrors,
  positionHistoryController.getPositionHistoryList
);

// One plantilla item's dedicated history page.
router.get(
  '/positions/history/:plantillaId',
  plantillaIdParams,
  handleValidationErrors,
  positionHistoryController.getPositionHistoryDetail
);

module.exports = router;
