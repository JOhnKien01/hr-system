const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();
const employeeController = require('../controllers/employeeController');
const leaveController = require('../controllers/leaveController');
const retirementSettingsController = require('../controllers/retirementSettingsController');
const exportSettingsController = require('../controllers/exportSettingsController');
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
  voidServiceRecordRules,
  employeeIdParams,
  serviceRecordParams,
  contractServiceRecordParams,
  createSuspensionRules,
  updateSuspensionRules,
  suspensionParams,
  removeSuspensionRules,
  leaveYearQueryRules,
  leaveAttendanceQueryRules,
  leaveEntryParams,
  createLeaveEntryRules,
  editLeaveEntryRules,
  leaveAccrualRules,
  leaveBatchAccrualRules,
} = require('../middleware/validators');
const recordStateController = require('../controllers/recordStateController');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { passcodeRateLimitMessage } = require('../utils/passcodeLockout');

// Permanent deletion re-verifies the Security Passcode server-side. A wrong
// passcode here is a real guess, so these routes share a per-user bucket
// (coworkers behind one office router share an IP — an IP bucket would let one
// person's attempts lock out everyone).
const purgePasscodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?.id ?? 'anonymous'),
  message: passcodeRateLimitMessage,
});

// Record corrections/deletions (Service Records and COS/JO contract records)
// also re-verify the passcode. A larger bucket than purge because a legitimate
// correction session (or a bulk action) is several requests, while the shared
// 20-attempt lockout is what stops guessing.
const recordWritePasscodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?.id ?? 'anonymous'),
  message: passcodeRateLimitMessage,
});

// Every route below serves employee data (names, TINs, emails, phone numbers,
// service records), so the whole router requires a signed-in session — the
// httpOnly cookie issued by POST /api/auth/login.
router.use(requireSession);
const { requirePermission, requireAnyPermission, enforceEmployeePermissions } = require('../middleware/permissions');
// Permission enforcement is now declared per-route (explicit guards) instead of
// a router-wide heuristic. enforceEmployeePermissions is retained only for the
// body-dependent service-record POST route below.

router.get('/employees/dropdowns', requireAnyPermission([
  { module: 'employees', action: 'view' },
  { module: 'dashboard', action: 'view' },
]), employeeController.getDropdownOptions);
router.get('/employees/dashboard-stats', requirePermission('dashboard', 'view'), employeeController.getDashboardStats);
router.get('/employees/dashboard/recent-promotions', requirePermission('dashboard', 'view'), employeeController.getRecentPromotions);

// Leave ledger — the per-employee ledger is the source of truth for balances.
// Registered before the generic /employees/:id route; the accrual batch is
// idempotent (UNIQUE account + accrual period), so retries are safe.
router.get('/employees/leave-ledger/summary', requirePermission('employees', 'leaveLedgerView'), leaveYearQueryRules, handleValidationErrors, leaveController.getLeaveLedgerSummary);
router.post('/employees/leave-accruals', leaveBatchAccrualRules, handleValidationErrors, requirePermission('settings', 'leaveAccrualsGenerate'), leaveController.generateLeaveAccruals);

// Annual leave entitlements (FL/ML, SPL, Wellness). Static paths, registered
// before /employees/:id so they are not captured by the generic route.
router.get('/employees/leave-entitlements', requirePermission('settings', 'leaveEntitlementsView'), leaveController.getLeaveEntitlements);
router.put('/employees/leave-entitlements/:code', requirePermission('settings', 'leaveEntitlementsEdit'), leaveController.updateLeaveEntitlement);

// Dashboard — Organizational Overview: units + their plantilla items, read
// from organizational_units / plantilla_information.
router.get(
  '/employees/organizational-units',
  requireAnyPermission([
    { module: 'plantilla', action: 'view' },
    { module: 'dashboard', action: 'view' },
  ]),
  organizationalUnitController.getOrganizationalUnitsOverview
);

// Record-state endpoints (Archive / Trash Bin). Registered BEFORE the
// parameterized routes so /employees/state/... is not captured by /:id.
router.get('/employees/state/archived', requirePermission('employees', 'view'), recordStateController.getArchivedEmployees);
router.get('/employees/state/trash', requirePermission('employees', 'view'), recordStateController.getTrashedEmployees);
router.get('/employees/state/contracts/archived', requirePermission('contracts', 'view'), recordStateController.getArchivedContracts);
router.get('/employees/state/contracts/trash', requirePermission('contracts', 'view'), recordStateController.getTrashedContracts);
router.post('/employees/state/trash/preview', requirePermission('employees', 'delete'), recordStateController.previewTrashCleanup);
// Irreversible: the request must carry the signed-in user's Security Passcode
// (`passcode` in the JSON body). The confirmation dialog's earlier verify call
// is only immediate feedback — this guard is the actual trust boundary.
router.post(
  '/employees/state/trash/purge-selected',
  purgePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  requirePermission('employees', 'delete'),
  recordStateController.purgeTrashSelected
);
router.post(
  '/employees/state/trash/purge',
  purgePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  requirePermission('employees', 'delete'),
  recordStateController.purgeTrash
);
router.post('/employees/state/trash/restore', requirePermission('employees', 'restore'), recordStateController.restoreTrashBulk);
router.post('/employees/state/trash', requirePermission('employees', 'delete'), recordStateController.trashEmployeesBulk);
router.post('/employees/state/archived/restore', requirePermission('employees', 'restore'), recordStateController.restoreArchivedBulk);
router.post('/employees/:id/archive', requirePermission('employees', 'archive'), employeeIdParams, handleValidationErrors, recordStateController.archiveEmployee);
router.post('/employees/:id/restore', requirePermission('employees', 'restore'), employeeIdParams, handleValidationErrors, recordStateController.restoreEmployee);
router.post('/employees/:id/trash', requirePermission('employees', 'delete'), employeeIdParams, handleValidationErrors, recordStateController.trashEmployee);
router.delete(
  '/employees/:id/permanent',
  purgePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  requirePermission('employees', 'delete'),
  employeeIdParams,
  handleValidationErrors,
  recordStateController.purgeEmployee
);

// Historical profile view for archived / trashed personnel (banner data,
// plantilla occupancy, and comparison with the current database). Registered
// before GET /employees/:id so the more specific path always wins.
router.get('/employees/:id/historical', requirePermission('employees', 'view'), employeeIdParams, handleValidationErrors, recordStateController.getEmployeeHistoricalRecord);

router.get('/employees/contract', requireAnyPermission([
  { module: 'contracts', action: 'view' },
  { module: 'dashboard', action: 'view' },
]), employeeController.getAllContractEmployees);
router.get('/employees/contract/:id', requirePermission('contracts', 'view'), employeeController.getContractEmployeeById);
router.put('/employees/contract/:id', requirePermission('contracts', 'edit'), updateContractEmployeeRules, handleValidationErrors, employeeController.updateContractEmployee);
// Manage Contract — renew or record a non-renewal (decision validated per
// action in the controller, since the required fields differ).
router.post('/employees/contract/:id/decision', requirePermission('contracts', 'contractDecision'), employeeIdParams, handleValidationErrors, employeeController.updateContractDecision);
// Contract History tab — renewal / non-renewal entries for this record.
router.get('/employees/contract/:id/history', requirePermission('contracts', 'contractHistoryView'), employeeIdParams, handleValidationErrors, employeeController.getContractHistory);
// Contract History tab — EVERY contract period held by this personnel.
router.get('/employees/contract/:id/service-records', requirePermission('contracts', 'contractServiceRecordsView'), employeeIdParams, handleValidationErrors, employeeController.getContractServiceRecords);
// COS/JO contract records are corrected/deleted like Service Records: the
// request carries the signed-in user's Security Passcode, re-verified here.
router.put(
  '/employees/contract/:id/service-records/:recordId',
  requirePermission('contracts', 'contractServiceRecordsEdit'),
  contractServiceRecordParams,
  handleValidationErrors,
  recordWritePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  employeeController.updateContractServiceRecord
);
router.delete(
  '/employees/contract/:id/service-records/:recordId',
  requirePermission('contracts', 'contractServiceRecordsDelete'),
  contractServiceRecordParams,
  handleValidationErrors,
  recordWritePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  employeeController.deleteContractServiceRecord
);
router.get('/employees', requireAnyPermission([
  { module: 'employees', action: 'view' },
  { module: 'dashboard', action: 'view' },
]), employeeController.getAllEmployees);
router.get('/employees/vacant-plantilla', requirePermission('employees', 'view'), employeeController.getVacantPlantillaItems);
router.post('/employees', requirePermission('employees', 'create'), createEmployeeRules, handleValidationErrors, employeeController.createEmployee);
router.post('/employees/bulk', requirePermission('employees', 'create'), bulkCreateEmployeesRules, handleValidationErrors, employeeController.bulkCreateEmployees);
// Single employee profile. Registered after every single-segment GET route
// (dropdowns, contract, ...) so /employees/contract is never captured as an id.
router.get('/employees/:id', requirePermission('employees', 'view'), employeeIdParams, handleValidationErrors, employeeController.getEmployeeById);
router.put('/employees/:id', requirePermission('employees', 'edit'), updateEmployeeRules, handleValidationErrors, employeeController.updateEmployee);
router.delete('/employees/:id', requirePermission('employees', 'delete'), employeeIdParams, handleValidationErrors, employeeController.deleteEmployee);
router.get('/employees/:id/service-record', requirePermission('employees', 'serviceRecordsView'), employeeIdParams, handleValidationErrors, employeeController.getServiceRecordHistory);
router.post('/employees/:id/service-record', enforceEmployeePermissions, appendServiceRecordRules, handleValidationErrors, employeeController.appendServiceRecord);
router.post('/employees/:id/service-record/previous', requirePermission('employees', 'serviceRecordsAdd'), addPreviousServiceRecordsRules, handleValidationErrors, employeeController.addPreviousServiceRecord);
router.get('/employees/:id/service-record/separation', requirePermission('employees', 'serviceRecordsView'), employeeIdParams, handleValidationErrors, employeeController.getServiceRecordSeparation);
router.delete(
  '/employees/:id/service-record/separation',
  requirePermission('employees', 'serviceRecordsSeparation'),
  employeeIdParams,
  handleValidationErrors,
  recordWritePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  employeeController.removeServiceRecordSeparation
);
// Corrections and voids are sensitive: the request must carry the signed-in
// user's Security Passcode (body.passcode), re-verified server-side. The
// frontend dialog's verify call is immediate feedback only.
router.put(
  '/employees/:id/service-record/:srId',
  requirePermission('employees', 'serviceRecordsEdit'),
  updateServiceRecordRules,
  handleValidationErrors,
  recordWritePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  employeeController.updateServiceRecord
);
// Erroneous/duplicate entries are voided, never physically deleted: the row,
// its values and the correction trail stay queryable for audit.
router.post(
  '/employees/:id/service-record/:srId/void',
  requirePermission('employees', 'serviceRecordsVoid'),
  voidServiceRecordRules,
  handleValidationErrors,
  recordWritePasscodeLimiter,
  requirePasscodeForDestructiveAction,
  employeeController.voidServiceRecord
);
router.delete('/employees/:id/service-record/:srId', requirePermission('employees', 'serviceRecordsVoid'), serviceRecordParams, handleValidationErrors, (req, res) => {
  res.status(405).json({ error: 'Service records cannot be deleted. Void the entry instead.' });
});

// Leave ledger per employee. Balances are calculated from the transaction
// history on every read; the request never supplies a balance.
router.get('/employees/:id/leave-ledger', requirePermission('employees', 'leaveLedgerView'), employeeIdParams, leaveYearQueryRules, handleValidationErrors, leaveController.getEmployeeLeaveLedger);
router.get('/employees/:id/leave-balance', requirePermission('employees', 'leaveLedgerView'), employeeIdParams, leaveYearQueryRules, handleValidationErrors, leaveController.getEmployeeLeaveBalance);
// Days present for a covered period, derived from the employee's leave records
// (there is no biometric attendance feed). Fills the covered-period picker.
router.get('/employees/:id/leave-attendance', requirePermission('employees', 'leaveLedgerView'), employeeIdParams, leaveAttendanceQueryRules, handleValidationErrors, leaveController.getEmployeeLeaveAttendance);
router.get('/employees/:id/leave-ledger/:entryId/history', requirePermission('employees', 'leaveLedgerView'), leaveEntryParams, handleValidationErrors, leaveController.getLeaveLedgerEntryHistory);
router.post('/employees/:id/leave-ledger', requirePermission('employees', 'leaveLedgerAdd'), createLeaveEntryRules, handleValidationErrors, leaveController.createLeaveLedgerEntry);
router.put('/employees/:id/leave-ledger/:entryId', requirePermission('employees', 'leaveLedgerEdit'), editLeaveEntryRules, handleValidationErrors, leaveController.updateLeaveLedgerEntry);
// Deleting a ledger row voids it (it leaves the balances but stays in the
// audit trail); the whole entry group is removed, not one line of a VL+SL row.
router.delete('/employees/:id/leave-ledger/:entryId', requirePermission('employees', 'leaveLedgerDelete'), leaveEntryParams, handleValidationErrors, leaveController.deleteLeaveLedgerEntry);
router.post('/employees/:id/leave-accrual', requirePermission('leave', 'create'), leaveAccrualRules, handleValidationErrors, leaveController.createEmployeeLeaveAccrual);

router.get('/settings/retirement', requireSession, requirePermission('settings', 'retirementView'), handleValidationErrors, retirementSettingsController.getRetirementSettings);
router.put('/settings/retirement', requireSession, requirePermission('settings', 'retirementEdit'), handleValidationErrors, retirementSettingsController.updateRetirementSettings);

router.get('/settings/export-defaults', requireSession, requirePermission('settings', 'exportDefaultsView'), exportSettingsController.getExportSettings);
router.put('/settings/export-defaults', requireSession, requirePermission('settings', 'exportDefaultsEdit'), exportSettingsController.updateExportSettings);

// Suspension records (personnel_suspension) — mounted after /:id service-record
// routes but they match /:id/suspensions so ordering against GET /employees/:id
// is safe (Express matches in registration order; these are more specific).
router.get('/employees/:id/suspensions', requirePermission('employees', 'suspensionsView'), employeeIdParams, handleValidationErrors, employeeController.getSuspensions);
router.post('/employees/:id/suspensions', requirePermission('employees', 'createSuspension'), createSuspensionRules, handleValidationErrors, employeeController.createSuspension);
router.put('/employees/:id/suspensions/:suspensionId', requirePermission('employees', 'updateSuspension'), updateSuspensionRules, handleValidationErrors, employeeController.updateSuspension);
router.post('/employees/:id/suspensions/:suspensionId/remove', requirePermission('employees', 'removeSuspension'), removeSuspensionRules, handleValidationErrors, employeeController.removeSuspension);
// History cleanup only: the controller refuses live suspensions so this route
// cannot bypass the soft-remove flow that keeps the event in history.
router.delete('/employees/:id/suspensions/:suspensionId', requirePermission('employees', 'deleteSuspension'), suspensionParams, handleValidationErrors, employeeController.deleteSuspension);
router.delete('/employees/:id/suspensions/derived/:serviceRecordId', requirePermission('employees', 'deleteSuspension'), employeeIdParams, handleValidationErrors, employeeController.clearDerivedSuspension);

module.exports = router;