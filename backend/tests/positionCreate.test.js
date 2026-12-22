const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) =>
  fs.readFileSync(path.resolve(__dirname, '..', relative), 'utf8');

const controller = read('controllers/positionHistoryController.js');
const routes = read('routes/positionHistoryRoutes.js');
const validators = read('middleware/validators.js');
const permissions = read('middleware/permissions.js');

const createHandler = controller.slice(
  controller.indexOf('exports.createPosition'),
  controller.indexOf('// ── DELETING A PLANTILLA ITEM'),
);
const deleteHandler = controller.slice(
  controller.indexOf('// ── DELETING A PLANTILLA ITEM'),
  controller.indexOf('// ── MANUALLY ENTERED PREVIOUS HOLDERS'),
);

test('creating a position is admin-only and session-gated', () => {
  assert.match(routes, /router\.use\(requireSession\)/);
  assert.match(
    routes,
    /router\.post\(\s*'\/positions',\s*requireAdmin,\s*positionCreateRules,\s*handleValidationErrors,\s*requirePasscodeForDestructiveAction,\s*positionHistoryController\.createPosition\s*\)/,
  );
  // Admin alone is not enough: the application lock passcode is re-verified.
  assert.match(routes, /requirePasscode\('\/positions'\)|requirePasscodeForDestructiveAction,\s*positionHistoryController\.createPosition/);
  // The role check is real, not a client-side hint.
  assert.match(permissions, /function requireAdmin\(req, res, next\)/);
  assert.match(permissions, /req\.user\?\.role !== 'admin'/);
  assert.match(permissions, /status\(403\)/);
  assert.match(permissions, /requireAdmin/);
});

test('the create modal fetches its options without needing a plantilla id', () => {
  assert.match(
    routes,
    /router\.get\(\s*'\/positions\/options',\s*requirePermission\('plantilla', 'view'\),\s*positionHistoryController\.getPositionCreateOptions\s*\)/,
  );
  assert.match(controller, /exports\.getPositionCreateOptions/);
  assert.match(controller, /options: await loadPositionOptions\(\)/);
});

test('the insert targets only existing plantilla_information columns', () => {
  assert.match(createHandler, /INSERT INTO plantilla_information/);
  assert.match(createHandler, /Object\.keys\(payload\)/);
  assert.match(createHandler, /VALUES \(\$\{columns\.map\(\(\) => '\?'\)\.join\(', '\)\}\)/);
  // Creation must never touch personnel, appointment or history rows.
  assert.doesNotMatch(createHandler, /service_record/);
  assert.doesNotMatch(createHandler, /official_employment/);
  assert.doesNotMatch(createHandler, /position_history_manual/);
  assert.doesNotMatch(createHandler, /UPDATE plantilla_information/);
});

test('duplicate items and bad foreign keys answer 409/400 before MySQL does', () => {
  assert.match(createHandler, /plantillaItemExists\(connection, payload\)/);
  assert.match(controller, /item_number <=> \? AND plantilla_year <=> \?/);
  assert.match(createHandler, /invalidPositionForeignKey\(connection, payload\)/);
  assert.match(createHandler, /status\(409\)/);
  assert.match(createHandler, /already exists/);
  assert.match(createHandler, /status\(400\)/);
  assert.match(createHandler, /rollback\(\)/);
});

test('creation is a transaction, returns 201 and is audited', () => {
  assert.match(createHandler, /await connection\.beginTransaction\(\)/);
  assert.match(createHandler, /await connection\.commit\(\)/);
  assert.match(createHandler, /connection\.release\(\)/);
  assert.match(createHandler, /res\.status\(201\)/);
  assert.match(createHandler, /action: 'added position'/);
  assert.match(createHandler, /actor: resolveAuditActor\(req\.user\)/);
});

test('delete is admin-only, session-gated and passcode-gated', () => {
  assert.match(
    routes,
    /router\.delete\(\s*'\/positions\/:plantillaId',\s*requireAdmin,\s*plantillaIdParams,\s*handleValidationErrors,\s*requirePasscodeForDestructiveAction,\s*positionHistoryController\.deletePosition\s*\)/,
  );
});

test('a referenced plantilla item is never deleted', () => {
  assert.match(deleteHandler, /FROM official_employment WHERE plantilla_id = \?/);
  assert.match(deleteHandler, /FROM service_record WHERE plantilla_id = \?/);
  assert.match(deleteHandler, /FROM position_history_manual WHERE plantilla_id = \?/);
  assert.match(deleteHandler, /if \(total > 0\)/);
  assert.match(deleteHandler, /status\(409\)/);
  assert.match(deleteHandler, /cannot be deleted/);
  // The refusal rolls back and the DELETE appears only after the check.
  assert.ok(deleteHandler.indexOf('status(409)') < deleteHandler.indexOf('DELETE FROM plantilla_information'));
});

test('delete locks the row, removes only that plantilla row and audits it', () => {
  assert.match(deleteHandler, /FOR UPDATE/);
  assert.match(deleteHandler, /status\(404\)/);
  assert.match(deleteHandler, /DELETE FROM plantilla_information WHERE plantilla_id = \?/);
  assert.doesNotMatch(deleteHandler, /DELETE FROM official_employment/);
  assert.doesNotMatch(deleteHandler, /DELETE FROM service_record/);
  assert.doesNotMatch(deleteHandler, /DELETE FROM position_history_manual/);
  assert.match(deleteHandler, /await connection\.commit\(\)/);
  assert.match(deleteHandler, /action: 'deleted position'/);
  assert.match(deleteHandler, /actor: resolveAuditActor\(req\.user\)/);
});

test('a new position title creates its positions row in the same transaction', () => {
  assert.match(createHandler, /INSERT INTO positions \(position_code, position_title\) VALUES \(\?, \?\)/);
  assert.match(createHandler, /payload\.position_id = createdTitle\.insertId/);
  assert.match(createHandler, /FROM positions WHERE LOWER\(position_title\) = LOWER\(\?\)/);
  // The catalog insert happens before the FK check and the plantilla insert.
  assert.ok(createHandler.indexOf('INSERT INTO positions') < createHandler.indexOf('invalidPositionForeignKey'));
  assert.ok(createHandler.indexOf('INSERT INTO positions') < createHandler.indexOf('INSERT INTO plantilla_information'));
});

test('the create validator requires the four core fields', () => {
  const createRules = validators.slice(
    validators.indexOf('exports.positionCreateRules = ['),
    validators.indexOf('exports.serviceRecordParams'),
  );

  assert.match(createRules, /body\('itemNumber'\)\.trim\(\)\.notEmpty\(\)/);
  assert.match(createRules, /body\('plantillaYear'\)\.toInt\(\)/);
  assert.match(createRules, /body\('positionId'\)\.optional\(\{ values: 'falsy' \}\)\.toInt\(\)/);
  assert.match(createRules, /body\('newPositionTitle'\)/);
  assert.match(createRules, /body\('newPositionCode'\)/);
  assert.match(createRules, /body\('salaryGrade'\)\.toInt\(\)/);
  assert.match(createRules, /isInt\(\{ min: 1901, max: 2155 \}\)/);
  assert.match(createRules, /isInt\(\{ min: 1, max: 127 \}\)/);
  // Unlike the updater, creation may not skip the core fields.
  assert.doesNotMatch(createRules, /if\(bodyHas\(/);
});
