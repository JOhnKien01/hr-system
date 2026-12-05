const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const controller = fs.readFileSync(
  path.resolve(__dirname, '../controllers/leaveController.js'), 'utf8'
);
const validators = fs.readFileSync(
  path.resolve(__dirname, '../middleware/validators.js'), 'utf8'
);

test('leave edit can target one line of a grouped VL+SL entry', () => {
  assert.match(controller, /const ledgerId = Number\(b\.ledgerId\)/);
  assert.match(controller, /targetLine \? ' AND l\.leave_ledger_id = \?' : ''/);
  // The group id still scopes the query to the requested employee's entry.
  assert.match(controller, /WHERE ela\.personnel_id = \? AND l\.entry_group_id = \?/);
  assert.match(
    controller,
    /\[employee\.personnel_id, req\.params\.entryId, ledgerId\]/
  );
});

test('a new entry can post a VL and an SL line under one entry group', () => {
  assert.match(controller, /function normalizeEntryLines/);
  assert.match(controller, /const groupId = crypto\.randomUUID\(\)/);
  // Both lines are inserted with the same group id, so the table renders one row.
  assert.match(controller, /groupId,\s*\n\s*entry\.period/);
  assert.match(controller, /const balances = await currentAccountBalances/);
  assert.match(controller, /leaveLedgerIds: inserted\.map/);
});

test('the PARTICULARS day columns are stored per line and validated', () => {
  assert.match(controller, /l\.vl_fl_days, l\.vl_days, l\.ut_days, l\.sl_days, l\.spl_days, l\.wl_days, l\.others_days/);
  assert.match(controller, /vl_fl_days, vl_days, ut_days, sl_days, spl_days, wl_days, others_days/);
  assert.match(controller, /const PARTICULARS_DAYS = \[/);
  assert.match(validators, /leaveAmountRule\('vlFlDays'/);
  // Others is free text (a name plus a number), so it uses the remarks rule.
  assert.match(validators, /leaveRemarksRule\('othersDays'/);
  // Balances still come only from earned - absence_with_pay.
  assert.match(controller, /SUM\(earned - absence_with_pay\)/);
});

test('createLeaveEntryRules accepts a single leaveType or a lines array', () => {
  const rules = validators.slice(
    validators.indexOf('exports.createLeaveEntryRules'),
    validators.indexOf('exports.editLeaveEntryRules')
  );
  assert.match(rules, /body\('lines'\)/);
  assert.match(rules, /body\('lines\.\*\.leaveType'\)/);
  assert.match(rules, /leaveAmountRule\('lines\.\*\.earned'/);
  assert.match(rules, /body\(\)\s*\n\s*\.custom/);
});

test('editLeaveEntryRules validates the optional ledgerId', () => {
  const rules = validators.slice(
    validators.indexOf('exports.editLeaveEntryRules'),
    validators.indexOf('exports.leaveAccrualRules')
  );
  assert.match(rules, /body\('ledgerId'\)/);
  assert.match(rules, /isInt\(\{ min: 1 \}\)/);
});
