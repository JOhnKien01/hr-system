const express = require('express');
const router = express.Router();
const employeeController = require('../controllers/employeeController');
const retirementSettingsController = require('../controllers/retirementSettingsController');
const organizationalUnitController = require('../controllers/organizationalUnitController');
const handleValidationErrors = require('../middleware/validate');
const {
  createEmployeeRules,
  bulkCreateEmployeesRules,
  updateEmployeeRules,
  updateContractEmployeeRules,
  appendServiceRecordRules,
  addPreviousServiceRecordsRules,
  updateServiceRecordRules,
  employeeIdParams,
  serviceRecordParams,
  contractServiceRecordParams,
  createSuspensionRules,
  updateSuspensionRules,
  suspensionParams,
  removeSuspensionRules,
} = require('../middleware/validators');
const recordStateController = require('../controllers/recordStateController');
const { requireSession } = require('../middleware/auth');

// Every route below serves employee data (names, TINs, emails, phone numbers,
// service records), so the whole router requires a signed-in session — the
// httpOnly cookie issued by POST /api/auth/login.
router.use(requireSession);

// Irreversible Trash Bin purges are gated on the signed-in user's real
// password. The check is the same bcrypt comparison Account Settings uses
// (middleware/auth.js); it runs on the server before any DELETE, and a
// missing or wrong password never reaches the purge controller.
const { verifyAccountPassword } = require('../middleware/auth');

async function requireCleanupPassword(req, res, next) {
  const check = await verifyAccountPassword(req.user, req.body?.currentPassword);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  return next();
}

router.get('/employees/dropdowns', employeeController.getDropdownOptions);
router.get('/employees/dashboard-stats', employeeController.getDashboardStats);
router.get('/employees/dashboard/recent-promotions', employeeController.getRecentPromotions);

// Dashboard — Organizational Overview: units + their plantilla items, read
// from organizational_units / plantilla_information.
router.get(
  '/employees/organizational-units',
  organizationalUnitController.getOrganizationalUnitsOverview
);

// Record-state endpoints (Archive / Trash Bin). Registered BEFORE the
// parameterized routes so /employees/state/... is not captured by /:id.
router.get('/employees/state/archived', recordStateController.getArchivedEmployees);
router.get('/employees/state/trash', recordStateController.getTrashedEmployees);
router.get('/employees/state/contracts/archived', recordStateController.getArchivedContracts);
router.get('/employees/state/contracts/trash', recordStateController.getTrashedContracts);
router.post('/employees/state/trash/preview', recordStateController.previewTrashCleanup);
router.post('/employees/state/trash/purge-selected', requireCleanupPassword, recordStateController.purgeTrashSelected);
router.post('/employees/state/trash/purge', requireCleanupPassword, recordStateController.purgeTrash);
router.post('/employees/state/trash/restore', recordStateController.restoreTrashBulk);
router.post('/employees/state/trash', recordStateController.trashEmployeesBulk);
router.post('/employees/state/archived/restore', recordStateController.restoreArchivedBulk);
router.post('/employees/:id/archive', employeeIdParams, handleValidationErrors, recordStateController.archiveEmployee);
router.post('/employees/:id/restore', employeeIdParams, handleValidationErrors, recordStateController.restoreEmployee);
router.post('/employees/:id/trash', employeeIdParams, handleValidationErrors, recordStateController.trashEmployee);
router.delete('/employees/:id/permanent', requireCleanupPassword, employeeIdParams, handleValidationErrors, recordStateController.purgeEmployee);

// Historical profile view for archived / trashed personnel (banner data,
// plantilla occupancy, and comparison with the current database). Registered
// before GET /employees/:id so the more specific path always wins.
router.get('/employees/:id/historical', employeeIdParams, handleValidationErrors, recordStateController.getEmployeeHistoricalRecord);

router.get('/employees/official', employeeController.getAllOfficialEmployees);
router.get('/employees/contract', employeeController.getAllContractEmployees);
router.get('/employees/contract/:id', employeeController.getContractEmployeeById);
router.put('/employees/contract/:id', updateContractEmployeeRules, handleValidationErrors, employeeController.updateContractEmployee);
// Manage Contract — renew or record a non-renewal (decision validated per
// action in the controller, since the required fields differ).
router.post('/employees/contract/:id/decision', employeeIdParams, handleValidationErrors, employeeController.updateContractDecision);
// Contract History tab — renewal / non-renewal entries for this record.
router.get('/employees/contract/:id/history', employeeIdParams, handleValidationErrors, employeeController.getContractHistory);
// Contract History tab — EVERY contract period held by this personnel.
router.get('/employees/contract/:id/service-records', employeeIdParams, handleValidationErrors, employeeController.getContractServiceRecords);
router.put('/employees/contract/:id/service-records/:recordId', contractServiceRecordParams, handleValidationErrors, employeeController.updateContractServiceRecord);
router.delete('/employees/contract/:id/service-records/:recordId', contractServiceRecordParams, handleValidationErrors, employeeController.deleteContractServiceRecord);
router.get('/employees', employeeController.getAllEmployees);
router.post('/employees', createEmployeeRules, handleValidationErrors, employeeController.createEmployee);
router.post('/employees/bulk', bulkCreateEmployeesRules, handleValidationErrors, employeeController.bulkCreateEmployees);
router.put('/employees/:id', updateEmployeeRules, handleValidationErrors, employeeController.updateEmployee);
router.delete('/employees/:id', employeeIdParams, handleValidationErrors, employeeController.deleteEmployee);
router.get('/employees/:id/service-record', employeeIdParams, handleValidationErrors, employeeController.getServiceRecordHistory);
router.post('/employees/:id/service-record', appendServiceRecordRules, handleValidationErrors, employeeController.appendServiceRecord);
router.post('/employees/:id/service-record/previous', addPreviousServiceRecordsRules, handleValidationErrors, employeeController.addPreviousServiceRecord);
router.put('/employees/:id/service-record/:srId', updateServiceRecordRules, handleValidationErrors, employeeController.updateServiceRecord);
router.delete('/employees/:id/service-record/:srId', serviceRecordParams, handleValidationErrors, employeeController.deleteServiceRecord);
router.get('/settings/retirement', requireSession, handleValidationErrors, retirementSettingsController.getRetirementSettings);
router.put('/settings/retirement', requireSession, handleValidationErrors, retirementSettingsController.updateRetirementSettings);

// Suspension records (personnel_suspension) — mounted after /:id service-record
// routes but they match /:id/suspensions so ordering against GET /employees/:id
// is safe (Express matches in registration order; these are more specific).
router.get('/employees/:id/suspensions', employeeIdParams, handleValidationErrors, employeeController.getSuspensions);
router.post('/employees/:id/suspensions', createSuspensionRules, handleValidationErrors, employeeController.createSuspension);
router.put('/employees/:id/suspensions/:suspensionId', updateSuspensionRules, handleValidationErrors, employeeController.updateSuspension);
router.post('/employees/:id/suspensions/:suspensionId/remove', removeSuspensionRules, handleValidationErrors, employeeController.removeSuspension);

module.exports = router;