const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) =>
  fs.readFileSync(path.resolve(__dirname, '..', relative), 'utf8');

const controller = read('controllers/positionHistoryController.js');
const routes = read('routes/positionHistoryRoutes.js');
const validators = read('middleware/validators.js');

test('direct edit routes stay session-gated and use the existing plantilla row', () => {
  assert.match(routes, /router\.use\(requireSession\)/);
  assert.match(routes, /router\.get\(\s*'\/positions\/:plantillaId\/edit'/);
  assert.match(routes, /router\.put\(\s*'\/positions\/:plantillaId'/);
  assert.match(routes, /positionHistoryController\.updatePosition/);
<<<<<<< HEAD
  assert.doesNotMatch(controller, /INSERT INTO plantilla_information/);
  assert.doesNotMatch(controller, /DELETE FROM plantilla_information/);
=======
  // Only the admin-only create handler may INSERT; the updater must stay a
  // partial UPDATE of an existing row.
  const updateHandlerSource = controller.slice(
    controller.indexOf('exports.updatePosition'),
    controller.indexOf('// ── CREATE'),
  );
  assert.doesNotMatch(updateHandlerSource, /INSERT INTO plantilla_information/);
  // Deleting a plantilla row is its own admin-only, passcode-gated endpoint;
  // the updater must never remove rows.
  assert.doesNotMatch(updateHandlerSource, /DELETE FROM plantilla_information/);
  const deleteHandlerSource = controller.slice(controller.indexOf('exports.deletePosition'));
  assert.match(deleteHandlerSource, /DELETE FROM plantilla_information/);
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
});

test('the update is a whitelisted partial UPDATE of existing schema columns', () => {
  assert.match(controller, /const POSITION_EDIT_COLUMNS = \{[\s\S]*?itemNumber: 'item_number'/);
  assert.match(controller, /const POSITION_EDIT_COLUMNS = \{[\s\S]*?organizationalUnitId: 'organizational_unit_id'/);
  assert.match(controller, /Object\.prototype\.hasOwnProperty\.call\(body, key\)/);
  assert.match(controller, /UPDATE plantilla_information\s+SET \$\{columns\.map/);
  assert.match(controller, /WHERE plantilla_id = \?/);
  const updateHandler = controller.slice(
    controller.indexOf('exports.updatePosition'),
    controller.indexOf('// ── MANUALLY ENTERED PREVIOUS HOLDERS'),
  );
  assert.doesNotMatch(updateHandler, /if \(!result\.affectedRows\)/);
  assert.match(controller, /duplicatePlantillaItem/);
  assert.match(controller, /UNIQUE\(position_id, item_number, plantilla_year\)/);
});

test('edit validation mirrors the schema and never writes history data', () => {
  assert.match(validators, /exports\.positionUpdateRules = \[/);
  assert.match(validators, /isLength\(\{ max: 30 \}\)\.withMessage\('Plantilla item number/);
  assert.match(validators, /isInt\(\{ min: 1901, max: 2155 \}\)\.withMessage\('Plantilla year/);
  assert.match(validators, /isInt\(\{ min: 1, max: 127 \}\)\.withMessage\('Salary grade/);
  for (const field of [
    'ppaAttributionId',
    'operatingUnitId',
    'areaId',
    'areaTypeId',
    'placeAssignmentId',
    'positionLevelId',
    'organizationalUnitId',
  ]) {
    assert.match(validators, new RegExp(`optionalIntegerRule\\('${field}'`));
  }
  assert.doesNotMatch(controller, /position_history_manual[\s\S]*UPDATE position_history_manual[\s\S]*updatePosition/);
});

test('position edits are attributed through the session actor', () => {
  assert.match(controller, /logSystemEvent/);
  assert.match(controller, /action: 'updated position'/);
  assert.match(controller, /actor: resolveAuditActor\(req\.user\)/);
});
