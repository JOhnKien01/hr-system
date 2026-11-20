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

test('editLeaveEntryRules validates the optional ledgerId', () => {
  const rules = validators.slice(
    validators.indexOf('exports.editLeaveEntryRules'),
    validators.indexOf('exports.leaveAccrualRules')
  );
  assert.match(rules, /body\('ledgerId'\)/);
  assert.match(rules, /isInt\(\{ min: 1 \}\)/);
});
