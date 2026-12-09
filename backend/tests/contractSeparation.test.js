// Contract of Service / Job Order — automatic separation & archiving tests.
//
// Pins the expiry rules the page's orange/red indicators already display:
//
//   ends today / in 1–3 days      → still active (orange)
//   ended 1–2 days ago            → still active (red), never separated early
//   ended 3 or more days ago      → "Did Not Renew" + archived, once only
//
// The database is faked here (no MySQL needed): processExpiredContracts accepts
// an injected pool, and the fake honors the same guarded UPDATE statements the
// real job issues, so repeat runs are proven to be no-ops.
//
// Run with:  node --test tests/contractSeparation.test.js
const assert = require('node:assert/strict');
const test = require('node:test');

const {
  CONTRACT_GRACE_DAYS,
  SEPARATION_ACTION,
  SEPARATION_REASON,
  daysSinceContractEnd,
  isDueForAutomaticSeparation,
  philippineToday,
  processExpiredContracts,
} = require('../utils/contractSeparationJob');

// Today is 5 November 2026 in the Philippines.
const TODAY = '2026-11-05';
const NOW = new Date('2026-11-05T01:00:00.000Z'); // 09:00 Manila
const PROCESSED_AT = '2026-11-05 09:00';

function contract(overrides = {}) {
  const employeeId = overrides.employee_id ?? 1;
  return {
    employee_id: employeeId,
    full_name: overrides.full_name || `Employee ${employeeId}`,
    contract_type: 'Contract of Service',
    contract_information_id: overrides.contract_information_id ?? employeeId * 10,
    contract_service_record_id: overrides.contract_service_record_id ?? employeeId * 100,
    engagement_date: '2026-01-05',
    separation_date: '2026-10-31',
    separation_cause: null,
    archived_at: null,
    ...overrides,
  };
}

// In-memory stand-in for the app pool. It models personnel.archived_at, the
// current period's separation_cause, audit_log and system_log, and throws for
// the employee ids listed in `failIds`.
function fakeDb(initialRows, { failIds = [] } = {}) {
  const rows = new Map(initialRows.map((row) => [row.employee_id, { ...row }]));
  const state = { audit: [], system: [] };

  const connection = {
    rolledBack: false,
    async beginTransaction() {},
    async commit() {},
    async rollback() {
      this.rolledBack = true;
    },
    release() {},
    async query(sql, values = []) {
      const text = String(sql).replace(/\s+/g, ' ').trim();

      if (text.startsWith('UPDATE personnel')) {
        const row = rows.get(values[0]);
        if (failIds.includes(values[0])) throw new Error('simulated database failure');
        if (!row || row.archived_at) return [{ affectedRows: 0 }, []];
        row.archived_at = '2026-11-05 09:00:00';
        return [{ affectedRows: 1 }, []];
      }

      if (text.startsWith('UPDATE contract_service_record')) {
        const row = [...rows.values()].find(
          (candidate) => candidate.contract_service_record_id === values[1],
        );
        if (!row) return [{ affectedRows: 0 }, []];
        if (!String(row.separation_cause ?? '').trim()) row.separation_cause = values[0];
        return [{ affectedRows: 1 }, []];
      }

      if (text.startsWith('INSERT INTO audit_log')) {
        state.audit.push({
          personnel_id: values[0],
          category: values[1],
          old_value: values[2],
          new_value: values[3],
          action: values[4],
          performed_by: values[5],
        });
        return [{ affectedRows: 1, insertId: state.audit.length }, []];
      }

      return [{ affectedRows: 1 }, []];
    },
  };

  const db = {
    state,
    rows,
    async query(sql, values = []) {
      const text = String(sql).replace(/\s+/g, ' ').trim();

      if (text.includes('DATE_SUB(CURDATE()')) {
        const active = [...rows.values()].filter(
          (row) => !row.archived_at && row.separation_date,
        );
        return [active.map((row) => ({ ...row })), []];
      }

      if (text.startsWith('INSERT INTO system_log')) {
        state.system.push({ performed_by: values[0], action: values[1], description: values[2] });
        return [{ affectedRows: 1 }, []];
      }

      return [[], []];
    },
    async getConnection() {
      return connection;
    },
  };

  return db;
}

function fakeLogger() {
  const errors = [];
  const infos = [];
  return {
    errors,
    infos,
    debug() {},
    info(event, context) {
      infos.push({ event, context });
    },
    warn() {},
    error(event, context) {
      errors.push({ event, context });
    },
  };
}

// ── Rules ───────────────────────────────────────────────────────────────────

test('counts whole calendar days since the contract end date', () => {
  assert.equal(daysSinceContractEnd('2026-11-05', TODAY), 0);
  assert.equal(daysSinceContractEnd('2026-11-04', TODAY), 1);
  assert.equal(daysSinceContractEnd('2026-11-03', TODAY), 2);
  assert.equal(daysSinceContractEnd('2026-11-02', TODAY), 3);
  assert.equal(daysSinceContractEnd('2026-11-01', TODAY), 4);
  assert.equal(daysSinceContractEnd('2026-11-06', TODAY), -1);

  for (const value of [null, undefined, '', 'not-a-date', '2026-02-30']) {
    assert.equal(daysSinceContractEnd(value, TODAY), null);
  }
});

test('a contract is separated on the third day after it ends, never before', () => {
  // Still running / expiring today / 1–2 days of red warning left.
  for (const endDate of ['2026-11-05', '2026-11-04', '2026-11-03']) {
    assert.equal(isDueForAutomaticSeparation(endDate, TODAY), false, `${endDate} must not be separated`);
  }

  // Exactly three days after the end date — separated and archived immediately.
  assert.equal(isDueForAutomaticSeparation('2026-11-02', TODAY), true);
  assert.equal(isDueForAutomaticSeparation('2026-11-01', TODAY), true);
  assert.equal(isDueForAutomaticSeparation('2026-10-01', TODAY), true);
  assert.equal(CONTRACT_GRACE_DAYS, 3);
});

test('the grace period is measured on the Philippine date', () => {
  // 2026-11-04 17:00 UTC is already 2026-11-05 01:00 in Manila.
  assert.equal(philippineToday(new Date('2026-11-04T17:00:00.000Z')), TODAY);
  // 2026-11-05 15:59 UTC is still 5 November in Manila; 16:01 is the 6th.
  assert.equal(philippineToday(new Date('2026-11-05T15:59:00.000Z')), '2026-11-05');
  assert.equal(philippineToday(new Date('2026-11-05T16:01:00.000Z')), '2026-11-06');
});

// ── Sweep ───────────────────────────────────────────────────────────────────

test('contracts three or more days past their end date are separated and archived', async () => {
  const db = fakeDb([
    contract({ employee_id: 1, separation_date: '2026-11-05' }), // ends today
    contract({ employee_id: 2, separation_date: '2026-11-07' }), // still running
    contract({ employee_id: 3, separation_date: '2026-11-04' }), // expired yesterday
    contract({ employee_id: 4, separation_date: '2026-11-03' }), // expired 2 days ago
    contract({ employee_id: 5, separation_date: '2026-11-02' }), // expired 3 days ago
    contract({
      employee_id: 6,
      full_name: 'Ana Cruz',
      contract_type: 'Job Order',
      engagement_date: '2026-02-01',
      separation_date: '2026-10-31',
    }),
    contract({ employee_id: 7, separation_date: '2026-10-26' }),
    contract({ employee_id: 8, separation_date: null }),
  ]);

  const summary = await processExpiredContracts({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.today, TODAY);
  assert.equal(summary.separated, 3);
  assert.deepEqual(
    summary.employees.map((employee) => employee.employee_id).sort((a, b) => a - b),
    [5, 6, 7],
  );

  // Still running / expiring today / 1–2 days into the red window: untouched.
  for (const id of [1, 2, 3, 4, 8]) {
    assert.equal(db.rows.get(id).archived_at, null, `employee ${id} must stay active`);
    assert.equal(db.rows.get(id).separation_cause, null, `employee ${id} keeps no reason`);
  }

  // Archived on the third day or later, with the end date kept as the effective
  // date.
  for (const id of [5, 6, 7]) {
    assert.ok(db.rows.get(id).archived_at, `employee ${id} must be archived`);
    assert.equal(db.rows.get(id).separation_cause, SEPARATION_REASON);
  }
  assert.equal(db.rows.get(6).separation_date, '2026-10-31', 'the end date is never moved');

  assert.equal(db.state.audit.length, 3);
  const jobOrder = db.state.audit.find((entry) => entry.personnel_id === 6);
  const thirdDay = db.state.audit.find((entry) => entry.personnel_id === 5);
  assert.ok(jobOrder && thirdDay, 'every separated record has a history entry');
  assert.deepEqual(
    { action: jobOrder.action, performed_by: jobOrder.performed_by },
    { action: SEPARATION_ACTION, performed_by: 'System (automatic)' },
  );
  assert.equal(jobOrder.old_value, 'Ana Cruz');
  // Contract type, both dates, the reason, the effective date and the actual
  // processing instant all reach the history record.
  assert.ok(jobOrder.new_value.includes('Job Order'));
  assert.ok(jobOrder.new_value.includes('2026-02-01 – 2026-10-31'));
  assert.ok(jobOrder.new_value.includes(SEPARATION_REASON));
  assert.ok(jobOrder.new_value.includes('effective 2026-10-31'));
  assert.ok(jobOrder.new_value.includes(`processed ${PROCESSED_AT} (Asia/Manila)`));
  // The record that ended exactly three days ago is separated at its own end date.
  assert.ok(thirdDay.new_value.includes('effective 2026-11-02'));

  // One system-level entry for the pass.
  assert.equal(db.state.system.length, 1);
  assert.ok(db.state.system[0].description.includes('3 contract record(s)'));
});

test('a repeated sweep creates no duplicate history or archive entries', async () => {
  const db = fakeDb([contract({ employee_id: 7, separation_date: '2026-10-26' })]);
  const logger = fakeLogger();

  const first = await processExpiredContracts({ db, now: NOW, logger });
  assert.equal(first.separated, 1);

  const second = await processExpiredContracts({ db, now: NOW, logger });
  const third = await processExpiredContracts({ db, now: NOW, logger });

  assert.equal(second.separated, 0);
  assert.equal(third.separated, 0);
  assert.equal(db.state.audit.length, 1, 'history is written exactly once');
  assert.equal(db.state.system.length, 1, 'one summary for the pass that did work');
  assert.equal(db.rows.get(7).separation_cause, SEPARATION_REASON);
  assert.ok(db.rows.get(7).archived_at);
});

test('an existing separation reason is never overwritten', async () => {
  const db = fakeDb([
    contract({ employee_id: 9, separation_date: '2026-10-26', separation_cause: 'Resigned' }),
  ]);

  const summary = await processExpiredContracts({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.separated, 1);
  assert.equal(db.rows.get(9).separation_cause, 'Resigned');
  assert.ok(db.rows.get(9).archived_at);
  assert.ok(db.state.audit[0].new_value.includes('Resigned'));
  assert.ok(db.state.audit[0].new_value.includes('existing reason kept'));
});

test('one failing record does not stop the rest of the sweep', async () => {
  const db = fakeDb(
    [
      contract({ employee_id: 7, separation_date: '2026-10-26' }),
      contract({ employee_id: 8, separation_date: '2026-10-25' }),
    ],
    { failIds: [8] },
  );
  const logger = fakeLogger();

  const summary = await processExpiredContracts({ db, now: NOW, logger });

  assert.equal(summary.separated, 1);
  assert.equal(summary.failed, 1);
  assert.equal(db.state.audit.length, 1);
  assert.equal(db.state.audit[0].personnel_id, 7);
  assert.equal(logger.errors.length, 1);
  assert.equal(logger.errors[0].event, 'contract_auto_separation_failed');
  assert.equal(logger.errors[0].context.employeeId, 8);
});

test('a record archived by someone else is skipped, not double-processed', async () => {
  const db = fakeDb([
    contract({ employee_id: 5, separation_date: '2026-10-26', archived_at: '2026-11-02 08:00:00' }),
  ]);

  const summary = await processExpiredContracts({ db, now: NOW, logger: fakeLogger() });

  assert.equal(summary.separated, 0);
  assert.equal(summary.skipped, 0, 'the query already excludes inactive records');
  assert.equal(db.state.audit.length, 0);
  assert.equal(db.state.system.length, 0);
});
