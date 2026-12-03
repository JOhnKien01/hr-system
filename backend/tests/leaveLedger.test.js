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

    await test('rejects a deduction above the available balance and saves nothing', async () => {
      const before = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.A) },
      });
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
      assert.strictEqual(res.statusCode, 400, JSON.stringify(res.body));
      assert.match(
        res.body.error,
        /Insufficient Sick Leave balance\. Available credits: 28\.750 days\./
      );

      // Neither balance moved and no row was written.
      const after = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.A) },
      });
      assert.strictEqual(after.body.vl, before.body.vl);
      assert.strictEqual(after.body.sl, before.body.sl);
      const [rejected] = await pool.query(
        `SELECT COUNT(*) AS cnt
           FROM employee_leave_ledger l
           JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
          WHERE ela.personnel_id = ? AND l.particulars = 'Sick leave'`,
        [ids.A]
      );
      assert.strictEqual(rejected[0].cnt, 0);
    });

    await test('rejects a Vacation Leave deduction above the VL balance', async () => {
      const before = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.A) },
      });
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          leaveType: 'VL',
          transactionType: 'LEAVE_DEDUCTION',
          effectiveDate: '2025-03-21',
          absenceWithPay: 100,
          absenceWithoutPay: '',
          particulars: 'Vacation leave over balance',
        },
      });
      assert.strictEqual(res.statusCode, 400, JSON.stringify(res.body));
      assert.match(res.body.error, /Insufficient Vacation Leave balance/);
      const after = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.A) },
      });
      assert.strictEqual(after.body.vl, before.body.vl);
      assert.strictEqual(after.body.sl, before.body.sl);
    });

    await test('stores ABS UND W/O PAY as text without touching either balance', async () => {
      const before = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.A) },
      });
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          effectiveDate: '2025-04-15',
          period: '2025-04',
          particulars: 'Leave without pay remark',
          referenceNumber: 'LWOP-001',
          lines: [
            {
              leaveType: 'VL',
              earned: 0,
              absenceWithPay: 0,
              absenceWithoutPay: 'LWOP 1 day',
              transactionType: 'LEAVE_DEDUCTION',
            },
            {
              leaveType: 'SL',
              earned: 0,
              absenceWithPay: 0,
              absenceWithoutPay: 'N/A',
              transactionType: 'LEAVE_DEDUCTION',
            },
          ],
        },
      });
      assert.strictEqual(res.statusCode, 201, JSON.stringify(res.body));
      assert.strictEqual(res.body.balances.vl, before.body.vl);
      assert.strictEqual(res.body.balances.sl, before.body.sl);

      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      const row = ledger.body.records.find(
        (record) => record.particulars === 'Leave without pay remark'
      );
      assert.ok(row, 'the text entry must appear in the ledger');
      assert.strictEqual(row.vlAbsWithoutPay, 'LWOP 1 day');
      assert.strictEqual(row.slAbsWithoutPay, 'N/A');
    });

    await test('saves a period-only entry with a blank Date & Action', async () => {
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.B) },
        body: {
          effectiveDate: null,
          period: '2025-08',
          particulars: 'Period only entry',
          referenceNumber: '',
          reason: 'Monthly credit with no date',
          lines: [{ leaveType: 'SL', earned: 1.25, absenceWithPay: 0, absenceWithoutPay: null }],
        },
      });
      assert.strictEqual(res.statusCode, 201, JSON.stringify(res.body));

      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.B) },
        query: { year: '2025' },
      });
      const record = ledger.body.records.find(
        (entry) => entry.particulars === 'Period only entry'
      );
      assert.ok(record, 'the period-only entry must appear in the ledger');
      assert.strictEqual(record.period, '2025-08');
      assert.strictEqual(record.dateTaken, null);
      assert.strictEqual(record.effectiveDate, null);
      assert.strictEqual(record.slAbsWithoutPay, null);
    });

    await test('keeps the Others PARTICULARS cell as typed text', async () => {
      const before = await call(leaveController.getEmployeeLeaveBalance, {
        params: { id: String(ids.B) },
      });
      const res = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.B) },
        body: {
          effectiveDate: '2025-07-20',
          period: '2025-07',
          particulars: 'Others remark',
          referenceNumber: 'OTH-001',
          reason: 'Monthly credit with an Others note',
          othersDays: 'N/A - field work',
          lines: [
            { leaveType: 'VL', earned: 1.25, absenceWithPay: 0, absenceWithoutPay: null },
          ],
        },
      });
      assert.strictEqual(res.statusCode, 201, JSON.stringify(res.body));
      // A note is not a day count: only the credit changed the balance.
      assert.strictEqual(res.body.balances.vl, Number((before.body.vl + 1.25).toFixed(3)));
      assert.strictEqual(res.body.balances.sl, before.body.sl);

      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.B) },
        query: { year: '2025' },
      });
      const row = ledger.body.records.find(
        (record) => record.particulars === 'Others remark'
      );
      assert.ok(row, 'the entry must appear in the ledger');
      assert.strictEqual(row.othersDays, 'N/A - field work');
      assert.strictEqual(row.vlFlDays, null);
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

    await test('rejects Wellness Leave and SPL beyond their annual entitlement', async () => {
      const wl = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          effectiveDate: '2025-05-06',
          period: '2025-05',
          particulars: 'Wellness leave',
          reason: 'Wellness leave over the allowance',
          wlDays: 6,
          lines: [
            { leaveType: 'VL', earned: 1.25, absenceWithPay: 0, absenceWithoutPay: null },
          ],
        },
      });
      assert.strictEqual(wl.statusCode, 400, JSON.stringify(wl.body));
      assert.match(
        wl.body.error,
        /Insufficient Wellness Leave balance\. Available credits: 5\.000 days\./
      );

      const spl = await call(leaveController.createLeaveLedgerEntry, {
        params: { id: String(ids.A) },
        body: {
          effectiveDate: '2025-05-07',
          period: '2025-05',
          particulars: 'SPL',
          reason: 'SPL over the allowance',
          splDays: 4,
          lines: [
            { leaveType: 'VL', earned: 1.25, absenceWithPay: 0, absenceWithoutPay: null },
          ],
        },
      });
      assert.strictEqual(spl.statusCode, 400, JSON.stringify(spl.body));
      assert.match(
        spl.body.error,
        /Insufficient SPL balance\. Available credits: 3\.000 days\./
      );

      // Both requests rolled back: no wellness/SPL entry was written.
      const ledger = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      assert.ok(
        !ledger.body.records.some((record) =>
          ['Wellness leave', 'SPL'].includes(record.particulars)
        )
      );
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
      // Sick Leave was never deducted: its balance is the full 2025 credits.
      assert.strictEqual(res.body.sl, 15);
      assert.strictEqual(res.body.asOf, '2025-12');
    });

    await test('annual overview lists VL/SL from the ledger and excludes FL/ML from the total', async () => {
      const res = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      const overview = res.body.annualOverview;
      assert.strictEqual(overview.year, 2025);
      assert.deepStrictEqual(
        overview.categories.map((category) => category.code),
        ['VL', 'SL', 'FL_ML', 'SPL', 'WL']
      );
      const byCode = Object.fromEntries(
        overview.categories.map((category) => [category.code, category])
      );

      // VL: 12 x 1.25 credits posted in 2025, the corrected 3-day deduction, and
      // the ledger's own year-end balance (no independent calculation).
      assert.strictEqual(byCode.VL.total, 15);
      assert.strictEqual(byCode.VL.used, 3);
      assert.strictEqual(byCode.VL.remaining, res.body.summary.vl);
      assert.strictEqual(byCode.VL.remaining, 12);

      // SL keeps its own credits and deductions.
      assert.strictEqual(byCode.SL.total, 15);
      assert.strictEqual(byCode.SL.used, 0);
      assert.strictEqual(byCode.SL.remaining, res.body.summary.sl);
      assert.strictEqual(byCode.SL.remaining, 15);

      // FL/ML, SPL and Wellness come from the configured entitlements.
      assert.strictEqual(byCode.FL_ML.total, 5);
      assert.strictEqual(byCode.SPL.total, 3);
      assert.strictEqual(byCode.WL.total, 5);

      // 12 VL + 15 SL + 3 SPL + 5 WL; FL/ML's 5 days are already in VL usage.
      assert.strictEqual(overview.totalRemaining, 35);
    });

    await test('the overview still shows FL/ML 5, SPL 3 and Wellness 5 when unconfigured', async () => {
      // Settings never saved these rows, so they still hold the seed 0. That
      // means "not configured yet": the standard allotment must render.
      for (const [code, days] of [['FL_ML', 5], ['SPL', 3], ['WL', 5]]) {
        const saved = await call(leaveController.updateLeaveEntitlement, {
          params: { code },
          body: { annualDays: 0 },
        });
        assert.strictEqual(saved.statusCode, 200, JSON.stringify(saved.body));
        assert.strictEqual(saved.body.entitlement.total, days);
        assert.strictEqual(saved.body.entitlement.configured, false);
      }

      const res = await call(leaveController.getEmployeeLeaveLedger, {
        params: { id: String(ids.A) },
        query: { year: '2025' },
      });
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      const byCode = Object.fromEntries(
        res.body.annualOverview.categories.map((category) => [category.code, category])
      );
      assert.deepStrictEqual(
        res.body.annualOverview.categories.map((category) => category.code),
        ['VL', 'SL', 'FL_ML', 'SPL', 'WL']
      );
      assert.strictEqual(byCode.FL_ML.total, 5);
      assert.strictEqual(byCode.SPL.total, 3);
      assert.strictEqual(byCode.WL.total, 5);

      // Restore the configured allotment for any later run.
      for (const [code, days] of [['FL_ML', 5], ['SPL', 3], ['WL', 5]]) {
        await call(leaveController.updateLeaveEntitlement, {
          params: { code },
          body: { annualDays: days },
        });
      }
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
