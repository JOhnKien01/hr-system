// The leave ledger's "delete" is a void: the row leaves the ledger and every
// balance sum, but its values and the required reason stay in the audit trail.
// These are source-level guards for the wiring, matching the existing leave
// ledger source tests (no DB fixture is needed for a route that only adds
// nullable columns).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const routes = read('routes/employeeRoutes.js');
const controller = read('controllers/leaveController.js');
const migration = read('migrations/migrate_leave_ledger_void.js');

test('the ledger exposes a DELETE route that voids the whole entry group', () => {
  assert.match(
    routes,
    /router\.delete\('\/employees\/:id\/leave-ledger\/:entryId', requirePermission\('employees', 'leaveLedgerDelete'\), leaveEntryParams, handleValidationErrors, leaveController\.deleteLeaveLedgerEntry\)/
  );
  assert.match(controller, /exports\.deleteLeaveLedgerEntry = async/);
  assert.match(controller, /WHERE entry_group_id = \? AND voided_at IS NULL/);
});

test('deleting requires a reason and keeps the old values in the audit trail', () => {
  assert.match(controller, /A reason is required to delete a leave ledger entry\./);
  assert.match(controller, /reason\.length < 5/);
  assert.match(controller, /voided_at = NOW\(\), voided_by = \?, void_reason = \?/);
  assert.match(controller, /VALUES \(\?, \?, 'deleted', \?, NULL, \?, \?\)/);
  assert.match(controller, /INSERT INTO employee_leave_ledger_audit/);
});

test('voided rows are excluded from the ledger and every balance sum', () => {
  assert.match(controller, /AND l\.voided_at IS NULL/);
  assert.match(controller, /WHERE leave_account_id = \? AND voided_at IS NULL/);
  assert.match(controller, /ON l\.leave_account_id = ela\.leave_account_id AND l\.voided_at IS NULL/);
  // The delete lookup finds only live lines of the employee's entry group.
  assert.match(
    controller,
    /WHERE ela\.personnel_id = \? AND l\.entry_group_id = \? AND l\.voided_at IS NULL/
  );
});

test('the history understands a deletion stored in old_values', () => {
  assert.match(controller, /a\.action, a\.old_values, a\.new_values/);
  assert.match(controller, /parseAuditValues\(row\.new_values \|\| row\.old_values\)/);
  assert.match(controller, /kind: row\.action === 'deleted' \? 'deleted' : 'edit'/);
});

test('the migration adds the three void columns idempotently', () => {
  for (const column of ['voided_at', 'voided_by', 'void_reason']) {
    assert.match(migration, new RegExp(`columnExists\\('employee_leave_ledger', '${column}'\\)`));
    assert.match(migration, new RegExp(`ADD COLUMN ${column} `));
  }
  assert.match(migration, /information_schema\.COLUMNS/);
});
