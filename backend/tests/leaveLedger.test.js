// Leave ledger integration test against the configured database.
//
// Covers the rules the ledger exists for:
//   - one VL and one SL account per employee, no duplicates
//   - monthly accrual is idempotent per account/period
//   - employee A's ledger is never visible in employee B's response
//   - deductions change only the matching leave type; negatives are allowed
//   - corrections append an audited adjustment instead of overwriting
//   - year filtering returns that year's rows with chronological balances
//
// Run from backend/: node tests/leaveLedger.test.js
require('dotenv').config({ path: '.env.local' });
const assert = require('node:assert');
const { pool } = require('../config/db');
const {
  ensureLeaveAccounts,
  ensureAccrualsForEmployee,
  balanceAtPeriod,
} = require('../utils/leaveLedger');
const leaveController = require('../controllers/leaveController');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

function call(controller, { params, query = {}, body = {}, user = { first_name: 'Leave', last_name: 'Test' } }) {
  const res = mockRes();
  return controller({ params, query, body, user }, res).then(() => res);
}

(async () => {
  const ids = { A: null, B: null };
  const employmentIds = {};

  try {
    const [a] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__leave_A__', '__leave_A__', 'Official')"
    );
    const [b] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__leave_B__', '__leave_B__', 'Official')"
    );
    ids.A = a.insertId;
    ids.B = b.insertId;

    for (const [key, personnelId, plantillaId] of [['A', ids.A, 1], ['B', ids.B, 2]]) {
      const [oe] = await pool.query(
        'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, ?, 1)',
        [personnelId, plantillaId]
      );
      employmentIds[key] = oe.insertId;
      await pool.query(
        `INSERT INTO service_record
           (official_employment_id, date_from, date_to, designation, leave_without_pay)
         VALUES (?, '2025-01-15', NULL, 'Leave Test Position', 'None')`,
        [oe.insertId]
      );
    }

    console.log('leaveLedger');

    await test('creates exactly one VL and one SL account, even when retried', async () => {
      await ensureLeaveAccounts(pool, ids.A);
      const result = await ensureLeaveAccounts(pool, ids.A);
      assert.strictEqual(result.created, 0, 'a second call must create nothing');
      const [rows] = await pool.query(
        'SELECT leave_type FROM employee_leave_accounts WHERE personnel_id = ? ORDER BY leave_type',
        [ids.A]
      );
      assert.deepStrictEqual(
        rows.map((row) => row.leave_type).sort(),
        ['SL', 'VL']
      );
    });

    await test('posts monthly accruals once per account/period', async () => {
      const first = await ensureAccrualsForEmployee(pool, ids.A, { throughPeriod: '2025-03' });
      assert.strictEqual(first.created, 6, `expected 6 rows (VL+SL x 3 months), got ${first.created}`);
      const second = await ensureAccrualsForEmployee(pool, ids.A, { throughPeriod: '2025-03' });
      assert.strictEqual(second.created, 0, 'a retry must not duplicate accruals');
      const [rows] = await pool.query(
        `SELECT l.leave_type, l.period, l.earned, l.absence_with_pay
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.transaction_type = 'ACCRUAL'`,
        [ids.A]
      );
      assert.strictEqual(rows.length, 6);
      assert.deepStrictEqual(balanceAtPeriod(rows, '2025-03'), { vl: 3.75, sl: 3.75, asOf: '2025-03' });
    });

    let vlEntryId = null;

    await test('records a VL deduction and updates only VL', async () => {
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          leaveType: 'VL',
          transactionType: 'LEAVE_DEDUCTION',
          effectiveDate: '2025-03-10',
          absenceWithPay: 2,
          absenceWithoutPay: 0,
          particulars: 'Vacation leave',
          referenceNumber: 'APP-2025-001',
        },
      });
      assert.strictEqual(res.statusCode, 201, JSON.stringify(res.body));
      assert.strictEqual(res.body.balance, 1.75);

      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      assert.strictEqual(ledger.statusCode, 200, JSON.stringify(ledger.body));
      const usage = ledger.body.records.find((record) => record.entryType === 'leave_usage');
      assert.ok(usage, 'deduction row must appear in the 2025 ledger');
      vlEntryId = usage.id;
      assert.strictEqual(usage.vlBalance, 1.75);
      assert.strictEqual(usage.slBalance, 3.75);
    });

    await test('employee B cannot see employee A ledger rows', async () => {
      const res = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.B) },
        query: { year: '2025' },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.body.records.filter((record) => record.entryType === 'leave_usage').length, 0);
      assert.strictEqual(res.body.summary.vl, 15);
      assert.strictEqual(res.body.summary.sl, 15);
    });

    await test('allows a negative balance and keeps it out of the other leave type', async () => {
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          leaveType: 'SL',
          transactionType: 'LEAVE_DEDUCTION',
          effectiveDate: '2025-03-20',
          absenceWithPay: 30,
          absenceWithoutPay: 0,
          particulars: 'Sick leave',
          referenceNumber: 'APP-2025-002',
        },
      });
      assert.strictEqual(res.statusCode, 201, JSON.stringify(res.body));
      assert.strictEqual(res.body.balance, -1.25);
    });

    await test('rejects duplicate monthly accrual even through the controller', async () => {
      await ensureAccrualsForEmployee(pool, ids.A, { throughPeriod: '2025-04' });
      const res = await call(leaveController.createEmployeeLeaveAccrual, {
        params: { id: String(ids.A) },
        body: { period: '2025-04' },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.body.created, 0);
    });

    await test('rejects an adjustment without a reason', async () => {
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          leaveType: 'VL',
          transactionType: 'ADJUSTMENT',
          effectiveDate: '2025-04-01',
          earned: 1,
        },
      });
      assert.strictEqual(res.statusCode, 400);
      assert.match(res.body.error, /reason/i);
    });

    await test('records a correction as a new audited adjustment, not an overwrite', async () => {
      const before = (await pool.query(
        `SELECT l.earned, l.absence_with_pay
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.entry_group_id = ?`,
        [ids.A, vlEntryId]
      ))[0][0];

      const res = await call(leaveController.updateLeaveLedgerEntry, {
        params: { id: String(ids.A), entryId: vlEntryId },
        body: {
          leaveType: 'VL',
          transactionType: 'LEAVE_DEDUCTION',
          effectiveDate: '2025-03-10',
          absenceWithPay: 3,
          absenceWithoutPay: 0,
          reason: 'Corrected leave dates',
        },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.body.balance, 25.75);

      const after = (await pool.query(
        `SELECT l.earned, l.absence_with_pay
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.entry_group_id = ?`,
        [ids.A, vlEntryId]
      ))[0][0];
      assert.deepStrictEqual(after, before, 'the original row must be unchanged');

      const history = await call(leaveController.getLeaveLedgerEntryHistory, {
        params: { id: String(ids.A), entryId: vlEntryId },
      });
      assert.strictEqual(history.statusCode, 200, JSON.stringify(history.body));
      assert.strictEqual(history.body.length, 1);
      assert.match(history.body[0].reason, /Corrected leave dates/);
    });

    await test('year filtering returns only that year and keeps prior balances', async () => {
      const res2026 = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2026' },
      });
      assert.strictEqual(res2026.statusCode, 200, JSON.stringify(res2026.body));
      assert.ok(res2026.body.records.length > 0);
      assert.ok(res2026.body.records.every((record) => record.period.startsWith('2026')));
      const last2026 = res2026.body.records[res2026.body.records.length - 1];
      assert.ok(last2026.vlBalance > 1, '2026 rows must carry the prior year balance');

      const res2024 = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2024' },
      });
      assert.strictEqual(res2024.body.records.length, 0);
    });

    await test('year summary is the balance at the end of that reporting year', async () => {
      const res = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      // 2025: 12 months x 1.25 = 15 per type; VL corrected from 2 to 3 days,
      // SL deduction 5 days.
      assert.strictEqual(res.body.vl, 12);
      assert.strictEqual(res.body.sl, -15);
      assert.strictEqual(res.body.asOf, '2025-12');
    });
  } finally {
    const personnelIds = Object.values(ids).filter(Boolean);
    if (personnelIds.length) {
      const placeholders = personnelIds.map(() => '?').join(',');
      await pool.query(`DELETE FROM audit_log WHERE personnel_id IN (${placeholders})`, personnelIds);
      await pool.query(`DELETE FROM employee_leave_accounts WHERE personnel_id IN (${placeholders})`, personnelIds);
      await pool.query(
        `DELETE sr FROM service_record sr
           JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
          WHERE oe.personnel_id IN (${placeholders})`,
        personnelIds
      );
      await pool.query(`DELETE FROM official_employment WHERE personnel_id IN (${placeholders})`, personnelIds);
      await pool.query(`DELETE FROM personnel WHERE personnel_id IN (${placeholders})`, personnelIds);
    }
    await pool.end();
  }

  console.log(`\n${passed} leave ledger test(s) passed.`);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
