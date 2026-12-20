// Structural guard: every action declared in utils/permissions.js MODULES must be
// referenced (as a string literal) somewhere in the backend source. A declared
// but unused action is a "dead permission" — a toggle in the UI that gates
// nothing. This test fails if such a drift is introduced.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const { MODULES } = require('../utils/permissions');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('every declared permission action is referenced in backend source', () => {
  const root = path.join(__dirname, '..');
  const files = ['routes', 'controllers', 'middleware', 'utils']
    .flatMap((d) => walk(path.join(root, d)));
  const corpus = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  const unused = [];
  for (const [mod, def] of Object.entries(MODULES)) {
    for (const action of def.actions) {
      const re = new RegExp("['\"]" + action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "['\"]");
      if (!re.test(corpus)) unused.push(`${mod}.${action}`);
    }
  }
  assert.deepEqual(unused, [], `Unused (dead) permission actions: ${unused.join(', ')}`);
});

test('every route file mounts requireSession', () => {
  const root = path.join(__dirname, '..', 'routes');
  for (const file of fs.readdirSync(root).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(
      src,
      /requireSession/,
      `${file} does not reference requireSession`
    );
  }
});

test('no router-wide heuristic permission inference remains', () => {
  const root = path.join(__dirname, '..', 'routes');
  for (const file of fs.readdirSync(root).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(
      src,
      /router\.use\(\s*(enforceEmployeePermissions|enforcePlantillaPermissions)\s*\)/,
      `${file} still mounts a heuristic permission middleware router-wide`
    );
  }
});

test('employee and position-history routes declare an explicit permission guard', () => {
  for (const file of ['employeeRoutes.js', 'positionHistoryRoutes.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'routes', file), 'utf8');
    const routeCount = (src.match(/router\.(get|post|put|patch|delete)\s*\(/g) || []).length;
    const guardCount = (src.match(/require(?:Any)?Permission\s*\(/g) || []).length
      + (src.match(/requireAdmin\b/g) || []).length
      + (src.match(/enforceEmployeePermissions\b/g) || []).length;
    assert.ok(
      guardCount >= routeCount,
      `${file}: ${routeCount} routes but only ${guardCount} permission guards`
    );
  }
});