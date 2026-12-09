// Plantilla vacancy guard — pure logic (the SQL side lives in
// utils/plantillaGuard.js against a live MySQL connection).
//
// Run with:  node tests/plantillaVacancy.test.js
const assert = require('node:assert');
const {
  PlantillaConflictError,
  plantillaConflictMessage,
} = require('../utils/plantillaGuard');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

console.log('plantillaConflictMessage');

// --- standard occupied-item message ---------------------------------------
test('names the plantilla item, title, and current occupant', () => {
  const row = {
    plantilla_id: 7,
    position_code: 'DOTrB',
    item_number: 'XXI-3',
    plantilla_year: '2024',
    position_title: 'Administrative Officer II',
  };
  const msg = plantillaConflictMessage(row, 'Juan Dela Cruz', 'restored');
  assert.ok(msg.includes('DOTrB-XXI-3-2024'));
  assert.ok(msg.includes('Administrative Officer II'));
  assert.ok(msg.includes('Juan Dela Cruz'));
  assert.strictEqual(
    msg,
    'The employee cannot be restored because plantilla position ' +
      'DOTrB-XXI-3-2024 (Administrative Officer II) is already occupied by ' +
      'another active official employee — Juan Dela Cruz. Please resolve the ' +
      'plantilla assignment conflict before restoring this record.'
  );
});

// --- fixture shapes: missing position_code / title / occupant --------------
test('falls back to plantilla_id when the item number is missing', () => {
  const msg = plantillaConflictMessage({ plantilla_id: 7 }, 'Occ', 'restored');
  assert.ok(msg.includes('plantilla position 7 '));
});

test('omits the position title parenthetical when absent', () => {
  const msg = plantillaConflictMessage({ plantilla_id: 7 }, null, 'restored');
  assert.ok(!msg.includes('('));
});

test('substitutes generic occupant wording when name is unknown', () => {
  const msg = plantillaConflictMessage({ plantilla_id: 7 }, null, 'restored');
  assert.ok(msg.includes('another active official employee.'));
});

// --- verb: created (employee-creation path uses the same guard) -----------
test('uses create wording and closing for the created verb', () => {
  const msg = plantillaConflictMessage({ plantilla_id: 7 }, 'Occ Name', 'created');
  assert.ok(msg.startsWith('The employee cannot be created because'));
  assert.ok(msg.endsWith('before creating this record.'));
});

// --- error class: carries 409 status for the controllers -------------------
test('PlantillaConflictError is a 409 error', () => {
  const err = new PlantillaConflictError('blocked');
  assert.strictEqual(err.status, 409);
  assert.strictEqual(err.name, 'PlantillaConflictError');
  assert.ok(err instanceof Error);
});

console.log(`\n${passed} plantilla-vacancy tests passed.`);

console.log('\nrestoreEmployee — end-to-end against the database');

// Creation fixtures use dedicated __VAC_* plantilla items so the test never
// touches real employees; everything is deleted again in the cleanup below.
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const { pool } = require('../config/db');
const { restoreEmployee, restoreArchivedBulk } = require('../controllers/recordStateController');

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
}

async function callRestore(personnelId, from = 'archive') {
  const res = mockRes();
  await restoreEmployee(
    { params: { id: String(personnelId) }, query: { from }, headers: {} },
    res
  );
  return res;
}

async function callBulkRestore(ids) {
  const res = mockRes();
  await restoreArchivedBulk({ body: { ids }, headers: {} }, res);
  return res;
}

// 200 paths call res.json() without res.status() — Express defaults to 200.
const codeOf = (res) => res.statusCode ?? 200;

(async () => {
  const rows = (q, params) => pool.query(q, params);
  const makePersonnel = async (first, last, { type = 'Official', state = 'archived' } = {}) => {
    const [r] = await rows(
      `INSERT INTO personnel (first_name, last_name, employment_type, archived_at)
       VALUES (?, ?, ?, ${state === 'archived' ? 'NOW()' : 'NULL'})`,
      [first, last, type]
    );
    return r.insertId;
  };
  const assign = async (personnelId, plantillaId) => {
    const [r] = await rows(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, ?, 1)',
      [personnelId, plantillaId]
    );
    return r.insertId;
  };
  const archiveNow = (personnelId) =>
    rows('UPDATE personnel SET archived_at = NOW() WHERE personnel_id = ?', [personnelId]);
  const isActive = async (personnelId) => {
    const [rs] = await rows(
      'SELECT archived_at, trashed_at, deleted_at FROM personnel WHERE personnel_id = ?',
      [personnelId]
    );
    return rs[0] && rs[0].archived_at == null && rs[0].trashed_at == null && rs[0].deleted_at == null;
  };
  const activeHoldersOf = async (plantillaId) => {
    const [rs] = await rows(
      `SELECT COUNT(*) c FROM official_employment oe
       JOIN personnel p ON p.personnel_id = oe.personnel_id
       WHERE oe.plantilla_id = ?
         AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL`,
      [plantillaId]
    );
    return rs[0].c;
  };

  let ok = 0;
  async function test(name, fn) {
    await fn();
    ok += 1;
    console.log(`  ok - ${name}`);
  }

  const created = { personnel: [], officialEmployment: [], plantilla: [], position: [] };

  try {
    // --- fixtures -----------------------------------------------------------
    const [pP] = await rows(
      "INSERT INTO positions (position_id, position_code, position_title) VALUES (NULL, '__VAC_P__', 'Vacancy Test P')"
    );
    created.position.push(pP.insertId);
    const [pQ] = await rows(
      "INSERT INTO positions (position_id, position_code, position_title) VALUES (NULL, '__VAC_Q__', 'Vacancy Test Q')"
    );
    created.position.push(pQ.insertId);
    const [pR] = await rows(
      "INSERT INTO positions (position_id, position_code, position_title) VALUES (NULL, '__VAC_R__', 'Vacancy Test R')"
    );
    created.position.push(pR.insertId);

    for (const [positionId, itemNumber] of [
      [pP.insertId, '9001'],
      [pQ.insertId, '9002'],
      [pR.insertId, '9003'],
    ]) {
      const [pl] = await rows(
        'INSERT INTO plantilla_information (position_id, item_number, plantilla_year) VALUES (?, ?, 2024)',
        [positionId, itemNumber]
      );
      created.plantilla.push(pl.insertId);
    }
    const plantP = created.plantilla[0];
    const plantQ = created.plantilla[1];
    const plantR = created.plantilla[2];

    // A: archived official on P. B: active official on P (the conflict).
    const empA = await makePersonnel('__vac_a__', '__vac__');
    created.personnel.push(empA);
    created.officialEmployment.push(await assign(empA, plantP));

    const empB = await makePersonnel('__vac_b__', '__vac__', { state: 'active' });
    created.personnel.push(empB);
    created.officialEmployment.push(await assign(empB, plantP));

    // X: active occupant on an unrelated item; C: archived official on it.
    const empX = await makePersonnel('__vac_x__', '__vac__', { state: 'active' });
    created.personnel.push(empX);
    created.officialEmployment.push(await assign(empX, plantQ));

    const empC = await makePersonnel('__vac_c__', '__vac__');
    created.personnel.push(empC);
    created.officialEmployment.push(await assign(empC, plantQ));

    // No oe row at all: Contract (COS/JO) and Official-without-plantilla.
    const empCOS = await makePersonnel('__vac_cos__', '__vac__', { type: 'Contract' });
    created.personnel.push(empCOS);
    const empNoOE = await makePersonnel('__vac_noe__', '__vac__');
    created.personnel.push(empNoOE);

    // Concurrency pair: both archived on the same vacant item R.
    const empE = await makePersonnel('__vac_e__', '__vac__');
    created.personnel.push(empE);
    created.officialEmployment.push(await assign(empE, plantR));
    const empF = await makePersonnel('__vac_f__', '__vac__');
    created.personnel.push(empF);
    created.officialEmployment.push(await assign(empF, plantR));

    // --- occupied plantilla: rejected, nothing changes ----------------------
    await test('rejects restore when item is occupied; record stays archived', async () => {
      const res = await callRestore(empA);
      assert.strictEqual(codeOf(res), 409, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.error, /plantilla assignment conflict/i);
      assert.match(res.body.error, /__vac_b__/);
      // Structured conflict data for the UI validation dialog.
      assert.match(res.body.conflict.plantilla_item, /9001/);
      assert.strictEqual(res.body.conflict.position_title, 'Vacancy Test P');
      assert.strictEqual(res.body.conflict.occupant_name, '__vac_b__ __vac__');
      assert.strictEqual(await isActive(empA), false, 'A must remain archived');
      assert.strictEqual(await isActive(empB), true, 'occupant B must be untouched');
      assert.strictEqual(await activeHoldersOf(plantP), 1, 'still exactly one active holder');
    });

    // --- archived occupant is not an active occupant -------------------------
    await test('allows restore when the only other holder is archived too', async () => {
      await archiveNow(empB);
      const res = await callRestore(empA);
      assert.strictEqual(codeOf(res), 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await isActive(empA), true, 'A should now be active');
      assert.strictEqual(await activeHoldersOf(plantP), 1);
    });

    // --- COS / JO: no plantilla check at all ---------------------------------
    await test('restores COS personnel without a plantilla check', async () => {
      const res = await callRestore(empCOS);
      assert.strictEqual(codeOf(res), 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await isActive(empCOS), true);
    });

    // --- official without a plantilla assignment -----------------------------
    await test('restores official personnel without plantilla assignment', async () => {
      const res = await callRestore(empNoOE);
      assert.strictEqual(codeOf(res), 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await isActive(empNoOE), true);
    });

    // --- unrelated occupant must not block -----------------------------------
    await test('unrelated occupied item does not block restoration', async () => {
      await archiveNow(empA); // free P again (A was the active holder)
      const res = await callRestore(empA); // X is active on Q — irrelevant to P
      assert.strictEqual(codeOf(res), 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await isActive(empA), true);
      await archiveNow(empA); // re-archive for the bulk tests below
    });

    // --- bulk: whole selection conflicting → 409, nothing restored ----------
    await test('bulk restore with all-conflict selection is fully rejected', async () => {
      const res = await callBulkRestore([empC]);
      assert.strictEqual(codeOf(res), 409, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      // Structured conflict data for the UI validation dialog.
      assert.match(res.body.error, /plantilla assignment conflict/i);
      assert.match(res.body.conflicts[0].plantilla_item, /9002/);
      assert.strictEqual(res.body.conflicts[0].position_title, 'Vacancy Test Q');
      assert.strictEqual(res.body.conflicts[0].occupant_name, '__vac_x__ __vac__');
      assert.strictEqual(await isActive(empC), false, 'C must remain archived');
      assert.strictEqual(await isActive(empX), true, 'occupant X untouched');
    });

    // --- bulk: mixed selection restores the good, skips the blocked ---------
    await test('bulk restore skips conflicting records, restores the rest', async () => {
      // freeP is still archived; empC is archived on the occupied item Q.
      const res = await callBulkRestore([empA, empC]);
      assert.strictEqual(codeOf(res), 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(res.body.restored, 1);
      assert.strictEqual(res.body.skipped.length, 1);
      assert.strictEqual(res.body.skipped[0].personnel_id, empC);
      assert.strictEqual(await isActive(empA), true);
      assert.strictEqual(await isActive(empC), false, 'C stays archived');
      await archiveNow(empA); // leave P free for the concurrency test
    });

    // --- concurrency: two simultaneous restores, exactly one wins -----------
    await test('concurrent restores of the same item produce one winner', async () => {
      const [resE, resF] = await Promise.all([callRestore(empE), callRestore(empF)]);
      const statuses = [codeOf(resE), codeOf(resF)].sort();
      assert.deepStrictEqual(statuses, [200, 409], `got ${statuses} ${JSON.stringify(resE.body)} ${JSON.stringify(resF.body)}`);
      assert.strictEqual(await activeHoldersOf(plantR), 1, 'exactly one active holder of the item');
      const winners = (
        await Promise.all([isActive(empE), isActive(empF)])
      ).filter(Boolean);
      assert.strictEqual(winners.length, 1);
    });

    console.log(`\n${ok} plantilla-restore end-to-end tests passed.`);
  } finally {
    for (const id of created.officialEmployment) {
      await rows('DELETE FROM official_employment WHERE official_employment_id = ?', [id]).catch(() => {});
    }
    for (const id of created.personnel) {
      await rows('DELETE FROM audit_log WHERE personnel_id = ?', [id]).catch(() => {});
      await rows('DELETE FROM personnel WHERE personnel_id = ?', [id]).catch(() => {});
    }
    for (const id of created.plantilla) {
      await rows('DELETE FROM plantilla_information WHERE plantilla_id = ?', [id]).catch(() => {});
    }
    for (const id of created.position) {
      await rows('DELETE FROM positions WHERE position_id = ?', [id]).catch(() => {});
    }
    await pool.end();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
