// Shared leave-ledger domain logic.
//
// The ledger is append-only: balances are always derived from the transaction
// rows, never from a mutable balance column. Accounts are one row per
// (personnel, leave type), so the UNIQUE key is what prevents duplicates.
//
// Eligibility follows the rest of the HRIS: an official_employment row makes
// the person a plantilla employee, and service_record.date_from is the
// existing source of truth for the date hired (there is no personnel.date_hired
// column). Accrual starts in the month of the earliest service record and stops
// at the recorded separation date, or (for archived/trashed personnel) at the
// last service-record end date.

const crypto = require('crypto');
const { philippineToday } = require('./contractSeparationJob');

const LEAVE_TYPES = ['VL', 'SL'];
const MONTHLY_ACCRUAL = 1.25;
const ACCRUAL_ACTOR = 'System (leave accrual)';

// The leave ledger is a MANUAL system: the office enters the credits and
// absences that actually happened, and the balance is computed from those
// entries. Filling the ledger with a generated 1.250 credit for every month
// since the date hired produces rows the office never recorded, so the
// automatic sweep is OFF unless LEAVE_AUTO_ACCRUAL is explicitly enabled.
//
// With it off, accounts are still created automatically (they are structure,
// not data) and accruals are posted only when someone asks for them
// (POST /employees/:id/leave-accrual).
function autoAccrualEnabled() {
  const flag = String(process.env.LEAVE_AUTO_ACCRUAL || '').trim().toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes' || flag === 'on';
}

function periodOf(value) {
  return String(value || '').slice(0, 7);
}

function currentPeriod(now = new Date()) {
  return philippineToday(now).slice(0, 7);
}

function addMonths(period, count) {
  const [year, month] = period.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + count, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Inclusive month range, e.g. 2025-01..2025-03 -> ['2025-01','2025-02','2025-03'].
function accrualPeriods(hireDate, endDate, throughPeriod) {
  const start = periodOf(hireDate);
  if (!/^\d{4}-\d{2}$/.test(start)) return [];
  const stop = periodOf(endDate) || throughPeriod;
  const last = stop && stop < throughPeriod ? stop : throughPeriod;
  if (!/^\d{4}-\d{2}$/.test(last) || start > last) return [];
  const periods = [];
  for (let period = start; period <= last; period = addMonths(period, 1)) {
    periods.push(period);
  }
  return periods;
}

function effectiveEndDate(row) {
  if (!row) return null;
  if (row.separation_date) return row.separation_date;
  if (row.archived_at || row.trashed_at) {
    return row.last_record_end || row.archived_date || row.trashed_date || null;
  }
  return null;
}

const eligibilitySelect = `
  SELECT p.personnel_id,
         p.first_name, p.middle_name, p.last_name, p.suffix_name,
         oe.official_employment_id,
         (SELECT MIN(sr.date_from) FROM service_record sr
           WHERE sr.official_employment_id = oe.official_employment_id
             AND sr.voided_at IS NULL AND sr.date_from IS NOT NULL) AS hire_date,
         (SELECT srs.separation_date FROM service_record_separation srs
           WHERE srs.official_employment_id = oe.official_employment_id
           LIMIT 1) AS separation_date,
         (SELECT MAX(sr2.date_to) FROM service_record sr2
           WHERE sr2.official_employment_id = oe.official_employment_id
             AND sr2.voided_at IS NULL) AS last_record_end,
         p.archived_at, p.trashed_at, p.deleted_at,
         DATE(p.archived_at) AS archived_date,
         DATE(p.trashed_at) AS trashed_date
    FROM personnel p
    JOIN official_employment oe ON oe.personnel_id = p.personnel_id`;

async function getEligibleEmployee(db, personnelId) {
  const [rows] = await db.query(`${eligibilitySelect} WHERE p.personnel_id = ?`, [personnelId]);
  return rows[0] || null;
}

async function getEligibleEmployees(db) {
  const [rows] = await db.query(
    `${eligibilitySelect} WHERE p.deleted_at IS NULL ORDER BY p.personnel_id`
  );
  return rows;
}

// Creates the missing VL/SL account rows. ON DUPLICATE KEY makes this safe to
// call from employee creation, the accrual job, a GET and the backfill.
async function ensureLeaveAccounts(db, personnelId) {
  const [existing] = await db.query(
    `SELECT leave_account_id, leave_type
       FROM employee_leave_accounts
      WHERE personnel_id = ?`,
    [personnelId]
  );
  const accounts = new Map(existing.map((row) => [row.leave_type, row.leave_account_id]));
  const missing = LEAVE_TYPES.filter((type) => !accounts.has(type));
  let created = 0;

  for (const leaveType of missing) {
    const [result] = await db.query(
      `INSERT INTO employee_leave_accounts (personnel_id, leave_type)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE leave_account_id = LAST_INSERT_ID(leave_account_id)`,
      [personnelId, leaveType]
    );
    // LAST_INSERT_ID() carries the existing id when the row already existed.
    const id = result.insertId || null;
    if (result.affectedRows === 1) created += 1;
    if (id) {
      accounts.set(leaveType, id);
    } else {
      const [rows] = await db.query(
        'SELECT leave_account_id FROM employee_leave_accounts WHERE personnel_id = ? AND leave_type = ?',
        [personnelId, leaveType]
      );
      if (rows[0]) accounts.set(leaveType, rows[0].leave_account_id);
    }
  }

  return { accounts, created };
}

// Inserts any missing monthly accruals for one employee up to throughPeriod.
// A null hire date means the employee has no service record yet: accounts exist,
// but nothing is accrued until HR records the appointment.
async function ensureAccrualsForEmployee(db, personnelId, {
  throughPeriod = currentPeriod(),
  actor = ACCRUAL_ACTOR,
  monthOnly = false,
} = {}) {
  const employee = await getEligibleEmployee(db, personnelId);
  if (!employee) return { eligible: false, created: 0, employee: null };

  const { accounts, created: accountsCreated } = await ensureLeaveAccounts(db, personnelId);
  if (!employee.hire_date) {
    return { eligible: true, created: 0, accountsCreated, employee };
  }

  const allPeriods = accrualPeriods(
    employee.hire_date,
    effectiveEndDate(employee),
    throughPeriod
  );
  const periods = monthOnly
    ? allPeriods.filter((period) => period === throughPeriod)
    : allPeriods;
  if (!periods.length) {
    return { eligible: true, created: 0, accountsCreated, employee };
  }

  const accountIds = LEAVE_TYPES.map((type) => accounts.get(type)).filter(Boolean);
  if (!accountIds.length) {
    return { eligible: true, created: 0, accountsCreated, employee };
  }

  const placeholders = accountIds.map(() => '?').join(',');
  const [accrualRows] = await db.query(
    `SELECT leave_account_id, leave_type, period, entry_group_id
       FROM employee_leave_ledger
      WHERE transaction_type = 'ACCRUAL'
        AND leave_account_id IN (${placeholders})
        AND period IN (${periods.map(() => '?').join(',')})`,
    [...accountIds, ...periods]
  );
  const existing = new Map();
  for (const row of accrualRows) {
    const key = `${row.leave_type}:${row.period}`;
    existing.set(key, row.entry_group_id);
  }

  const values = [];
  for (const period of periods) {
    const groupId = existing.get(`VL:${period}`) || existing.get(`SL:${period}`) || crypto.randomUUID();
    for (const leaveType of LEAVE_TYPES) {
      const accountId = accounts.get(leaveType);
      if (!accountId || existing.has(`${leaveType}:${period}`)) continue;
      values.push([
        accountId, leaveType, 'ACCRUAL', groupId, period,
        'Monthly leave credit', MONTHLY_ACCRUAL, 0, 0, actor,
      ]);
    }
  }

  if (!values.length) {
    return { eligible: true, created: 0, accountsCreated, employee };
  }

  const [result] = await db.query(
    `INSERT INTO employee_leave_ledger
       (leave_account_id, leave_type, transaction_type, entry_group_id, period,
        particulars, earned, absence_with_pay, absence_without_pay, created_by)
     VALUES ?
     ON DUPLICATE KEY UPDATE leave_ledger_id = leave_ledger_id`,
    [values]
  );

  return {
    eligible: true,
    created: result.affectedRows || 0,
    accountsCreated,
    employee,
  };
}

// Backfill every eligible employee. Idempotent; used by the migration and the
// startup accrual job.
async function ensureAllLeaveLedger(db, { throughPeriod = currentPeriod(), actor = ACCRUAL_ACTOR } = {}) {
  const employees = await getEligibleEmployees(db);
  let accountsCreated = 0;
  let accrualsCreated = 0;
  const failed = [];

  for (const employee of employees) {
    try {
      const result = await ensureAccrualsForEmployee(db, employee.personnel_id, {
        throughPeriod,
        actor,
      });
      accountsCreated += result.accountsCreated || 0;
      accrualsCreated += result.created || 0;
    } catch (err) {
      failed.push({ personnelId: employee.personnel_id, message: err.message });
    }
  }

  return { employees: employees.length, accountsCreated, accrualsCreated, failed };
}

// Creates the VL/SL accounts for every eligible employee WITHOUT writing any
// transaction. Accounts are structure, not data: they must exist so the office
// can record real entries, but no balance is implied by them.
async function ensureAllLeaveAccounts(db) {
  const employees = await getEligibleEmployees(db);
  let accountsCreated = 0;
  const failed = [];

  for (const employee of employees) {
    try {
      const result = await ensureLeaveAccounts(db, employee.personnel_id);
      accountsCreated += result.created || 0;
    } catch (err) {
      failed.push({ personnelId: employee.personnel_id, message: err.message });
    }
  }

  return { employees: employees.length, accountsCreated, failed };
}

function ledgerTypeOf(row) {
  if (row.transaction_type === 'ACCRUAL') return 'accrual';
  if (row.transaction_type === 'LEAVE_DEDUCTION') return 'leave_usage';
  return row.corrects_ledger_id ? 'balance_correction' : 'credit_adjustment';
}

const emptyRecord = () => ({
  vlEarned: 0, vlAbsWithPay: 0, vlAbsWithoutPay: null, vlAdjustment: 0,
  slEarned: 0, slAbsWithPay: 0, slAbsWithoutPay: null, slAdjustment: 0,
});

// Converts flat per-leave-type rows into the paired row shape the existing
// ledger table renders, appending the running balance after each group.
function buildLedgerView(rows, { year, currentPeriod: cutoffPeriod = currentPeriod() } = {}) {
  const running = { VL: 0, SL: 0 };
  const groups = new Map();

  for (const row of rows) {
    const amount = Number(row.earned) - Number(row.absence_with_pay);
    running[row.leave_type] = Number((running[row.leave_type] + amount).toFixed(3));

    const groupId = row.entry_group_id || `row-${row.leave_ledger_id}`;
    if (!groups.has(groupId)) {
      groups.set(groupId, {
        id: groupId,
        employeeId: row.personnel_id,
        ledgerIds: [],
        transactions: [],
        ...emptyRecord(),
        period: row.period,
        particulars: row.particulars,
        reference: row.reference_number || '',
        // Informational leave-type day counts; never used for balances.
        vlFlDays: row.vl_fl_days === null || row.vl_fl_days === undefined ? null : Number(row.vl_fl_days),
        vlDays: row.vl_days === null || row.vl_days === undefined ? null : Number(row.vl_days),
        utDays: row.ut_days === null || row.ut_days === undefined ? null : Number(row.ut_days),
        slDays: row.sl_days === null || row.sl_days === undefined ? null : Number(row.sl_days),
        splDays: row.spl_days === null || row.spl_days === undefined ? null : Number(row.spl_days),
        wlDays: row.wl_days === null || row.wl_days === undefined ? null : Number(row.wl_days),
        // Others is free text (a number, a remark or both), never a day count.
        othersDays: row.others_days ?? null,
        // Per-particular selected leave dates and remarks (JSON).
        particularDates: (() => {
          let pd = row.particular_dates;
          if (typeof pd === 'string') {
            try { pd = JSON.parse(pd); } catch (e) { pd = null; }
          }
          if (pd && typeof pd === 'object') {
            return pd.dates || pd.particularDates || {};
          }
          return {};
        })(),
        particularRemarks: (() => {
          let pd = row.particular_dates;
          if (typeof pd === 'string') {
            try { pd = JSON.parse(pd); } catch (e) { pd = null; }
          }
          if (pd && typeof pd === 'object') {
            return pd.remarks || pd.particularRemarks || {};
          }
          return {};
        })(),
        particularDatesRaw: row.particular_dates ?? null,
        // Covered period behind an automatically computed credit. NULL on every
        // manual/legacy row, whose earned figure stays exactly as recorded.
        periodStart: row.period_start || null,
        periodEnd: row.period_end || null,
        daysPresent:
          row.days_present === null || row.days_present === undefined
            ? null
            : Number(row.days_present),
        tableIIICredit:
          row.table_iii_credit === null || row.table_iii_credit === undefined
            ? null
            : Number(row.table_iii_credit),
        attendanceReference: row.attendance_reference || '',
        dateTaken: row.date_taken || null,
        correctsLedgerId: row.corrects_ledger_id || null,
        createdBy: row.created_by || '',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    }

    const group = groups.get(groupId);
    const prefix = row.leave_type === 'VL' ? 'vl' : 'sl';
    group.ledgerIds.push(row.leave_ledger_id);
    group.transactions.push({ leaveLedgerId: row.leave_ledger_id, leaveType: row.leave_type });
    group[`${prefix}Earned`] = Number(row.earned);
    group[`${prefix}AbsWithPay`] = Number(row.absence_with_pay);
    // ABS UND W/O PAY is free text (a number, a remark or both) and is never
    // part of the balance formula, so it travels to the UI untouched.
    group[`${prefix}AbsWithoutPay`] = row.absence_without_pay ?? null;
    if (row.transaction_type === 'ADJUSTMENT') {
      group[`${prefix}Adjustment`] = Number(row.earned);
    }
    group[`${prefix}Balance`] = running[row.leave_type];
    group.vlBalance = running.VL;
    group.slBalance = running.SL;
    if (row.transaction_type !== 'ACCRUAL') group.entryType = ledgerTypeOf(row);
    else group.entryType = group.entryType || 'accrual';
    if (row.transaction_type) group.transactionType = row.transaction_type;
  }

  const all = [...groups.values()].map((group) => ({
    ...group,
    // No synthetic date: a row whose Date & Action was left blank stays blank.
    effectiveDate: group.dateTaken || null,
    leaveType: group.transactions.length === 1 ? group.transactions[0].leaveType : null,
    ledgerId: group.ledgerIds.length === 1 ? group.ledgerIds[0] : null,
  }));

  const selectedYear = year ? String(year) : null;
  const records = selectedYear
    ? all.filter((record) => record.period.startsWith(selectedYear))
    : all;
  const recordsByYear = {};
  for (const record of all) {
    const recordYear = record.period.slice(0, 4);
    if (!recordsByYear[recordYear]) recordsByYear[recordYear] = [];
    recordsByYear[recordYear].push(record);
  }

  return {
    all,
    records,
    recordsByYear,
    summary: balanceAtPeriod(rows, cutoffPeriod),
  };
}

// Balance as of the end of a period, from the transactions alone.
function balanceAtPeriod(rows, cutoffPeriod) {
  const totals = { VL: 0, SL: 0 };
  for (const row of rows) {
    if (row.period > cutoffPeriod) continue;
    totals[row.leave_type] += Number(row.earned) - Number(row.absence_with_pay);
  }
  return {
    vl: Number(totals.VL.toFixed(3)),
    sl: Number(totals.SL.toFixed(3)),
    asOf: cutoffPeriod,
  };
}

module.exports = {
  LEAVE_TYPES,
  MONTHLY_ACCRUAL,
  ACCRUAL_ACTOR,
  autoAccrualEnabled,
  periodOf,
  currentPeriod,
  addMonths,
  accrualPeriods,
  effectiveEndDate,
  getEligibleEmployee,
  getEligibleEmployees,
  ensureLeaveAccounts,
  ensureAccrualsForEmployee,
  ensureAllLeaveLedger,
  ensureAllLeaveAccounts,
  buildLedgerView,
  balanceAtPeriod,
};
