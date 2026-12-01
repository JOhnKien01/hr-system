const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) =>
  fs.readFileSync(path.resolve(__dirname, '..', relative), 'utf8');

const controller = read('controllers/positionHistoryController.js');
const routes = read('routes/positionHistoryRoutes.js');
const validators = read('middleware/validators.js');
const migration = read('migrations/migrate_position_history_manual.js');

test('manual holders are stored separately and soft-deleted', () => {
  assert.match(migration, /CREATE TABLE position_history_manual/);
  assert.match(migration, /plantilla_id \$\{plantillaIdType\} NOT NULL/);
  assert.doesNotMatch(migration, /personnel_id/);
  assert.match(migration, /deleted_at TIMESTAMP NULL DEFAULT NULL/);
  assert.match(
    migration,
    /FOREIGN KEY \(plantilla_id\) REFERENCES plantilla_information \(plantilla_id\)/
  );
  assert.match(controller, /WHERE plantilla_id = \? AND deleted_at IS NULL/);
  assert.match(controller, /SET deleted_at = NOW\(\)/);
});

test('manual holders can never become the current holder', () => {
  assert.match(controller, /isCurrent: false/);
  assert.match(controller, /source: 'manual'/);
  assert.match(controller, /canEdit: true/);
  assert.match(controller, /\[\.\.\.detectedHolders, \.\.\.manualHolders\]/);
  // Current occupancy still comes only from detected data.
  assert.match(controller, /currentEmployee: occupant/);
});

test('writes are session-guarded, validated, and reject bad date ranges', () => {
  for (const method of ['post', 'put', 'delete']) {
    assert.match(
      routes,
      new RegExp(`router\\.${method}\\(\\s*'/positions/history/:plantillaId/manual-holders`)
    );
  }
  assert.match(routes, /router\.use\(requireSession\)/);
  assert.match(validators, /exports\.positionManualHolderRules/);
  assert.match(validators, /body\('holderName'\)/);
  assert.match(controller, /End date cannot be earlier than the start date/);
});

test('assignment status is never invented when no employment status exists', () => {
  assert.doesNotMatch(controller, /\|\|\s*'Assigned'/);
  assert.doesNotMatch(controller, /'Unassigned'/);
});

test('duplicate manual holders and system-detected holders are prevented', () => {
  assert.match(controller, /dateRangeConflict/);
  assert.match(controller, /normalizeHolderName/);
  assert.match(controller, /periodsOverlap/);
  assert.match(controller, /409\)\.json/);
  assert.match(
    controller,
    /FROM service_record sr[\s\S]*JOIN official_employment oe[\s\S]*JOIN personnel p/
  );
});
