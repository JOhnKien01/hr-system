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
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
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

    // The ledger is manual: credits are posted explicitly, never on read.
    await ensureAccrualsForEmployee(pool, ids.A, { throughPeriod: '2026-11' });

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
      // 23 posted monthly credits (2025-01..2026-11) = 28.750, minus 2 days.
      assert.strictEqual(res.body.balance, 26.75);

      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      assert.strictEqual(ledger.statusCode, 200, JSON.stringify(ledger.body));
      const usage = ledger.body.records.find((record) => record.entryType === 'leave_usage');
      assert.ok(usage, 'deduction row must appear in the 2025 ledger');
      vlEntryId = usage.id;
      // The running balance ON the row is the balance as of that month:
      // three posted credits (3.750) minus the 2 days deducted.
      assert.strictEqual(usage.vlBalance, 1.75);
      assert.strictEqual(usage.slBalance, 3.75);
    });

    await test('employee B cannot see employee A ledger rows', async () => {
      // The ledger is manual: nothing accrues on read, so the test posts
      // B's own credits the way the office would.
      await ensureAccrualsForEmployee(pool, ids.B, { throughPeriod: '2025-12' });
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

    await test('posts a VL and an SL line from one grouped inline entry', async () => {
      const before = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.B) },
        query: { year: '2025' },
      });

      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.B) },
        body: {
          effectiveDate: '2025-06-15',
          particulars: 'Mid-year leave credit',
          referenceNumber: 'INLINE-2025-001',
          reason: 'Mid-year credit granted',
          vlFlDays: 1.5,
          slDays: 0.5,
          splDays: 0,
          wlDays: null,
          othersDays: null,
          lines: [
            { leaveType: 'VL', earned: 1.5, absenceWithPay: 0, absenceWithoutPay: 0 },
            { leaveType: 'SL', earned: 0.5, absenceWithPay: 0, absenceWithoutPay: 0 },
          ],
        },
      });
      assert.strictEqual(res.statusCode, 201, JSON.stringify(res.body));
      assert.strictEqual(res.body.leaveLedgerIds.length, 2);
      assert.strictEqual(
        res.body.balances.vl,
        Number((before.body.summary.vl + 1.5).toFixed(3))
      );
      assert.strictEqual(
        res.body.balances.sl,
        Number((before.body.summary.sl + 0.5).toFixed(3))
      );

      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.B) },
        query: { year: '2025' },
      });
      const grouped = ledger.body.records.find(
        (record) => record.particulars === 'Mid-year leave credit'
      );
      assert.ok(grouped, 'the grouped entry must appear in the ledger');
      assert.strictEqual(grouped.transactions.length, 2);
      assert.strictEqual(grouped.vlEarned, 1.5);
      assert.strictEqual(grouped.slEarned, 0.5);
      // The PARTICULARS day counts are informational and shared by the group.
      assert.strictEqual(grouped.vlFlDays, 1.5);
      assert.strictEqual(grouped.slDays, 0.5);
      assert.strictEqual(grouped.splDays, 0);
      assert.strictEqual(grouped.wlDays, null);
      assert.strictEqual(grouped.othersDays, null);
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

    await test('records an in-place edit with an audited trail of the old values', async () => {
      const before = (await pool.query(
        `SELECT l.earned, l.absence_with_pay, l.particulars
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.entry_group_id = ?`,
        [ids.A, vlEntryId]
      ))[0][0];

      const res = await call(leaveController.updateLeaveLedgerEntry, {
        params: { id: String(ids.A), entryId: vlEntryId },
        body: {
          leaveType: 'VL',
          effectiveDate: '2025-03-10',
          earned: 0,
          absenceWithPay: 3,
          absenceWithoutPay: 0,
          particulars: 'Vacation leave (corrected)',
          reason: 'Corrected leave dates',
        },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));

      const after = (await pool.query(
        `SELECT l.earned, l.absence_with_pay, l.particulars
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.entry_group_id = ?`,
        [ids.A, vlEntryId]
      ))[0][0];
      assert.strictEqual(Number(after.absence_with_pay), 3, 'the line carries the corrected value');
      assert.strictEqual(after.particulars, 'Vacation leave (corrected)');

      const history = await call(leaveController.getLeaveLedgerEntryHistory, {
        params: { id: String(ids.A), entryId: vlEntryId },
      });
      assert.strictEqual(history.statusCode, 200, JSON.stringify(history.body));
      const edit = history.body.find((entry) => entry.kind === 'edit');
      assert.ok(edit, 'the edit must appear in the change history');
      assert.match(edit.reason, /Corrected leave dates/);
    });

    await test('rejects an edit without a reason', async () => {
      const res = await call(leaveController.updateLeaveLedgerEntry, {
        params: { id: String(ids.A), entryId: vlEntryId },
        body: {
          leaveType: 'VL',
          effectiveDate: '2025-03-10',
          absenceWithPay: 5,
          reason: '',
        },
      });
      assert.strictEqual(res.statusCode, 400);
      assert.match(res.body.error, /reason/i);
    });

    await test('rejects editing a monthly accrual row', async () => {
      const [[accrual]] = await pool.query(
        `SELECT l.entry_group_id
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.transaction_type = 'ACCRUAL'
          LIMIT 1`,
        [ids.A]
      );
      const res = await call(leaveController.updateLeaveLedgerEntry, {
        params: { id: String(ids.A), entryId: accrual.entry_group_id },
        body: {
          leaveType: 'VL',
          effectiveDate: '2025-03-10',
          earned: 2,
          reason: 'Trying to edit an accrual',
        },
      });
      assert.strictEqual(res.statusCode, 400, JSON.stringify(res.body));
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
      // 2025: 12 months x 1.25 = 15 per type; VL deduction corrected from 2 to
      // 3 days, SL deduction 5 days.
      assert.strictEqual(res.body.vl, 12);
      assert.strictEqual(res.body.sl, -15);
      assert.strictEqual(res.body.asOf, '2025-12');
    });

    await test('deleting an entry requires a reason and is scoped to the employee', async () => {
      const [[grouped]] = await pool.query(
        `SELECT l.entry_group_id
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.particulars = 'Mid-year leave credit'
          LIMIT 1`,
        [ids.B]
      );

      const noReason = await call(leaveController.deleteLeaveLedgerEntry, {
        params: { id: String(ids.B), entryId: grouped.entry_group_id },
        body: { reason: '   ' },
      });
      assert.strictEqual(noReason.statusCode, 400);
      assert.match(noReason.body.error, /reason/i);

      // Employee A cannot remove employee B's entry.
      const foreign = await call(leaveController.deleteLeaveLedgerEntry, {
        params: { id: String(ids.A), entryId: grouped.entry_group_id },
        body: { reason: 'Wrong employee' },
      });
      assert.strictEqual(foreign.statusCode, 404);
    });

    await test('deleting voids both lines, drops them from the ledger and the balances, and keeps the audit trail', async () => {
      const [[grouped]] = await pool.query(
        `SELECT l.entry_group_id
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.particulars = 'Mid-year leave credit'
          LIMIT 1`,
        [ids.B]
      );
      const groupId = grouped.entry_group_id;
      const before = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.B) },
      });

      const res = await call(leaveController.deleteLeaveLedgerEntry, {
        params: { id: String(ids.B), entryId: groupId },
        body: { reason: 'Duplicate mid-year credit' },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.body.deleted, 2);
      assert.strictEqual(
        res.body.balances.vl,
        Number((before.body.vl - 1.5).toFixed(3)),
        'the removed VL earned must leave the balance'
      );
      assert.strictEqual(
        res.body.balances.sl,
        Number((before.body.sl - 0.5).toFixed(3)),
        'the removed SL earned must leave the balance'
      );

      // Gone from the ledger view but still stored, with the reason.
      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.B) },
      });
      assert.ok(
        !ledger.body.records.some((record) => record.particulars === 'Mid-year leave credit'),
        'the voided entry must not be listed'
      );
      const [lines] = await pool.query(
        `SELECT l.voided_at, l.void_reason
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.entry_group_id = ?`,
        [ids.B, groupId]
      );
      assert.strictEqual(lines.length, 2);
      assert.ok(
        lines.every((line) => line.voided_at && line.void_reason === 'Duplicate mid-year credit')
      );

      const [audits] = await pool.query(
        `SELECT a.action, a.old_values, a.reason
           FROM employee_leave_ledger_audit a
          WHERE a.leave_ledger_id IN (
            SELECT l.leave_ledger_id FROM employee_leave_ledger l
             WHERE l.entry_group_id = ?
          )
          ORDER BY a.audit_id`,
        [groupId]
      );
      assert.strictEqual(audits.length, 2);
      for (const audit of audits) {
        assert.strictEqual(audit.action, 'deleted');
        assert.strictEqual(audit.reason, 'Duplicate mid-year credit');
        const values =
          typeof audit.old_values === 'string' ? JSON.parse(audit.old_values) : audit.old_values;
        assert.ok(
          ['VL', 'SL'].includes(values.leaveType),
          'the removed values stay in old_values'
        );
      }

      // The change history still resolves for the voided entry.
      const history = await call(leaveController.getLeaveLedgerEntryHistory, {
        params: { id: String(ids.B), entryId: groupId },
      });
      assert.strictEqual(history.statusCode, 200, JSON.stringify(history.body));
      const deleted = history.body.filter((entry) => entry.kind === 'deleted');
      assert.strictEqual(deleted.length, 2);
      assert.match(deleted[0].reason, /Duplicate mid-year credit/);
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
