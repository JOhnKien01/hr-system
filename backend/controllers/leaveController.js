const crypto = require('crypto');
const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { resolveAuditActor } = require('../utils/auditActor');
const { logEmployeeEvent, logSystemEvent } = require('../utils/auditLogger');
const { publish } = require('../utils/realtime');
const { rejectActiveSuspension, getActiveSuspension, isRangeInSuspension } = require('../utils/suspensionGuard');
const {
  LEAVE_TYPES,
  MONTHLY_ACCRUAL,
  autoAccrualEnabled,
  periodOf,
  currentPeriod,
  getEligibleEmployee,
  ensureLeaveAccounts,
  ensureAccrualsForEmployee,
  ensureAllLeaveLedger,
  buildLedgerView,
} = require('../utils/leaveLedger');
const {
  MAX_ENTITLEMENT_DAYS,
  loadEntitlements,
  usedDays,
  annualLeaveOverview,
} = require('../utils/leaveEntitlements');
const { attendanceForPeriod } = require('../utils/leaveAttendance');
const {
  ATTENDANCE_REFERENCE_MAX,
  dateOnly,
  daysPresentProblem,
  hasField,
  optionalAttendanceReference,
  optionalCreditDays,
  optionalDate,
  rangeProblem,
  vlCreditFor,
} = require('../utils/leaveCredit');

const log = createLogger('leave');

const TRANSACTION_TYPES = ['LEAVE_DEDUCTION', 'ADJUSTMENT'];
const MAX_AMOUNT = 9999999.999;

const LEAVE_TYPE_LABELS = { VL: 'Vacation Leave', SL: 'Sick Leave' };
// ABS UND W/O PAY and the PARTICULARS Others cell are free text, not numbers the
// balance is derived from.
const MAX_ABSENCE_REMARKS = 120;
const MAX_PARTICULARS_TEXT = 120;

// undefined/null/blank -> NULL (nothing recorded). Anything else is kept as the
// user typed it: a number, letters, or a combination.
function absenceRemarks(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (text.length > MAX_ABSENCE_REMARKS) {
    throw fail(
      400,
      `Absence without pay must be ${MAX_ABSENCE_REMARKS} characters or fewer.`
    );
  }
  return text;
}

function hasAbsenceRemarks(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

function particularDatesJson(entry) {
  const dates = entry?.particularDates && typeof entry.particularDates === 'object' ? entry.particularDates : null;
  const remarks = entry?.particularRemarks && typeof entry.particularRemarks === 'object' ? entry.particularRemarks : null;
  if (!dates && !remarks) return null;
  return JSON.stringify({ dates: dates || {}, remarks: remarks || {} });
}

// The PARTICULARS block is split into these leave-type day columns.
// They are informational: balances still come from earned - absence_with_pay.
const PARTICULARS_DAYS = [
  ['vlFlDays', 'vl_fl_days'],
  ['vlDays', 'vl_days'],
  ['utDays', 'ut_days'],
  ['slDays', 'sl_days'],
  ['splDays', 'spl_days'],
  ['wlDays', 'wl_days'],
  // Others is descriptive only and takes remarks as well as numbers, so it is
  // never parsed as a day count.
  ['othersDays', 'others_days', { text: true }],
];

function nullableAmount(value) {
  return value === null || value === undefined ? null : Number(value);
}

// undefined = the caller did not send the field (keep the stored value on an
// edit); null = clear it; otherwise a validated three-decimal number.
function optionalDays(body, camel, snake) {
  const provided =
    Object.prototype.hasOwnProperty.call(body, camel) ||
    Object.prototype.hasOwnProperty.call(body, snake);
  if (!provided) return undefined;
  const raw = body[camel] ?? body[snake];
  if (raw === undefined || raw === null || raw === '') return null;
  const value = amount(raw);
  if (value === null) throw fail(400, 'Leave-type days must be valid numbers.');
  if (value < 0) throw fail(400, 'Leave-type days must not be negative.');
  if (Math.abs(value) > MAX_AMOUNT) {
    throw fail(400, 'Leave-type days are out of the allowed range.');
  }
  return Number(value.toFixed(3));
}

// undefined = the caller did not send the field (keep the stored value on an
// edit); null = clear it; otherwise the trimmed text exactly as typed.
function optionalRemarks(body, camel, snake) {
  const provided =
    Object.prototype.hasOwnProperty.call(body, camel) ||
    Object.prototype.hasOwnProperty.call(body, snake);
  if (!provided) return undefined;
  const text = String(body[camel] ?? body[snake] ?? '').trim();
  if (!text) return null;
  if (text.length > MAX_PARTICULARS_TEXT) {
    throw fail(400, `Others must be ${MAX_PARTICULARS_TEXT} characters or fewer.`);
  }
  return text;
}

function amount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function employeeName(employee) {
  return [employee.first_name, employee.middle_name, employee.last_name, employee.suffix_name]
    .filter(Boolean)
    .join(' ');
}

function cutoffForYear(year, todayPeriod = currentPeriod()) {
  if (!year) return todayPeriod;
  const currentYear = Number(todayPeriod.slice(0, 4));
  return Number(year) < currentYear ? `${year}-12` : todayPeriod;
}

const ledgerSelect = `
  SELECT l.leave_ledger_id, l.leave_type, l.transaction_type, l.entry_group_id,
         l.period, l.particulars, l.earned, l.absence_with_pay,
         l.absence_without_pay, l.date_taken, l.reference_number,
         l.corrects_ledger_id, l.created_by,
         l.vl_fl_days, l.vl_days, l.ut_days, l.sl_days, l.spl_days, l.wl_days, l.others_days,
         l.particular_dates,
         DATE_FORMAT(l.period_start, '%Y-%m-%d') AS period_start,
         DATE_FORMAT(l.period_end, '%Y-%m-%d') AS period_end,
         l.days_present, l.table_iii_credit, l.attendance_reference,
         DATE_FORMAT(l.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
         DATE_FORMAT(l.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
         ela.personnel_id
    FROM employee_leave_ledger l
    JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
   WHERE ela.personnel_id = ?
     AND l.voided_at IS NULL
   ORDER BY CASE WHEN l.particulars = 'Monetization' THEN 1 ELSE 0 END, l.period, COALESCE(l.date_taken, l.period), l.leave_ledger_id`;

async function loadLedgerRows(db, personnelId) {
  const [rows] = await db.query(ledgerSelect, [personnelId]);
  return rows;
}

function ledgerResponse(rows, { year, todayPeriod } = {}) {
  const view = buildLedgerView(rows, {
    year,
    currentPeriod: cutoffForYear(year, todayPeriod),
  });
  const years = [...new Set(rows.map((row) => row.period.slice(0, 4)))].sort().reverse();
  return { ...view, years };
}

async function accountsWithBalances(db, personnelId, cutoff) {
  const [rows] = await db.query(
    `SELECT ela.leave_account_id, ela.leave_type,
            COALESCE(SUM(l.earned - l.absence_with_pay), 0) AS balance
       FROM employee_leave_accounts ela
       LEFT JOIN employee_leave_ledger l
         ON l.leave_account_id = ela.leave_account_id
        AND l.period <= ?
        AND l.voided_at IS NULL
      WHERE ela.personnel_id = ?
      GROUP BY ela.leave_account_id, ela.leave_type`,
    [cutoff, personnelId]
  );
  const accounts = { VL: null, SL: null };
  for (const row of rows) {
    accounts[row.leave_type] = {
      leaveAccountId: row.leave_account_id,
      balance: Number(Number(row.balance).toFixed(3)),
    };
  }
  return accounts;
}

async function summaryResponse(db, personnelId, year) {
  const todayPeriod = currentPeriod();
  const cutoff = cutoffForYear(year, todayPeriod);
  const accounts = await accountsWithBalances(db, personnelId, cutoff);
  return {
    employeeId: Number(personnelId),
    year: year ? Number(year) : null,
    currentPeriod: todayPeriod,
    asOf: cutoff,
    vl: accounts.VL?.balance || 0,
    sl: accounts.SL?.balance || 0,
    accounts,
  };
}

async function requireEligibleEmployee(db, personnelId) {
  const employee = await getEligibleEmployee(db, personnelId);
  if (!employee) {
    const error = new Error('Leave ledger is only available for plantilla employees.');
    error.status = 404;
    throw error;
  }
  return employee;
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// The audit trail stores the edited line's values as JSON; a malformed or
// missing payload must never break the history view.
function parseAuditValues(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

// Validates the request payload server-side; the client's projected balance is
// never read or trusted.
function normalizeEntryPayload(body, { requireReason = false } = {}) {
  const leaveType = String(body.leaveType || body.leave_type || '').toUpperCase();
  if (!LEAVE_TYPES.includes(leaveType)) {
    throw fail(400, 'Select a valid leave type (VL or SL).');
  }

  const transactionType = String(
    body.transactionType || body.transaction_type || ''
  ).toUpperCase();
  if (!TRANSACTION_TYPES.includes(transactionType)) {
    throw fail(400, 'Transaction type must be LEAVE_DEDUCTION or ADJUSTMENT.');
  }

  const effectiveDate = String(body.effectiveDate || body.effective_date || '').trim();
  if (effectiveDate && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw fail(400, 'Enter a valid effective date.');
  }
  // The reporting period is selected on its own (the row's Period dropdown), so
  // an entry no longer needs a date to exist. A typed date is the action date;
  // when no period was selected, its month is used as the period (the previous
  // behaviour for callers that only send a date).
  const requestedPeriod = String(body.period || '').trim();
  const period = /^\d{4}-\d{2}$/.test(requestedPeriod)
    ? requestedPeriod
    : effectiveDate
      ? periodOf(effectiveDate)
      : '';
  if (!/^\d{4}-\d{2}$/.test(period)) {
    throw fail(400, 'Select a valid reporting period.');
  }

  const earned = amount(body.earned ?? (transactionType === 'ADJUSTMENT' ? body.adjustment : 0));
  if (earned === null) throw fail(400, 'Enter a valid adjustment amount.');
  if (
    transactionType === 'ADJUSTMENT' &&
    earned === 0 &&
    amount(body.absenceWithPay ?? body.absence_with_pay ?? 0) === 0 &&
    !hasAbsenceRemarks(body.absenceWithoutPay ?? body.absence_without_pay)
  ) {
    throw fail(400, 'Adjustment amount must not be zero.');
  }

  const absenceWithPay = amount(body.absenceWithPay ?? body.absence_with_pay ?? 0);
  // ABS UND W/O PAY is free text and is never part of the balance formula, so it
  // is stored exactly as typed (NULL when the field was left empty).
  const absenceWithoutPay = absenceRemarks(
    body.absenceWithoutPay ?? body.absence_without_pay
  );
  if (absenceWithPay === null) {
    throw fail(400, 'Absence days must be a valid number.');
  }
  if (absenceWithPay < 0) {
    throw fail(400, 'Absence days must not be negative.');
  }
  if (
    transactionType === 'LEAVE_DEDUCTION' &&
    absenceWithPay === 0 &&
    !hasAbsenceRemarks(absenceWithoutPay) &&
    earned === 0
  ) {
    throw fail(400, 'Enter absence days or earned credits.');
  }

  for (const value of [earned, absenceWithPay]) {
    if (Math.abs(value) > MAX_AMOUNT) {
      throw fail(400, 'Leave amount is out of the allowed range.');
    }
  }

  const reason = String(body.reason || '').trim();
  if (requireReason && !reason) {
    throw fail(400, 'A reason is required for an adjustment or correction.');
  }

  const particulars = String(
    body.particulars || (transactionType === 'LEAVE_DEDUCTION' ? 'Leave usage' : reason)
  ).trim();
  if (!particulars) throw fail(400, 'Particulars are required.');
  if (particulars.length > 255) throw fail(400, 'Particulars must be 255 characters or fewer.');

  const referenceNumber = String(body.referenceNumber || body.reference || '').trim();
  if (referenceNumber.length > 100) {
    throw fail(400, 'Reference number must be 100 characters or fewer.');
  }

  const days = {};
  for (const [camel, column, options] of PARTICULARS_DAYS) {
    days[camel] = options?.text
      ? optionalRemarks(body, camel, column) ?? null
      : optionalDays(body, camel, column) ?? null;
  }

  // Covered period and confirmed days present. They drive the automatic Table
  // III credit, and the exact reference value is always recomputed here.
  const periodStart = optionalDate(body, 'periodStart', 'period_start') ?? null;
  const periodEnd = optionalDate(body, 'periodEnd', 'period_end') ?? null;
  const providedDaysPresent = optionalCreditDays(body, 'daysPresent', 'days_present');
  const daysPresent = providedDaysPresent === undefined ? null : providedDaysPresent;
  const attendanceReference = optionalAttendanceReference(body) ?? null;

  const rangeMessage = rangeProblem(periodStart, periodEnd, period);
  if (rangeMessage) throw fail(400, rangeMessage);
  if (daysPresent !== null) {
    const daysMessage = daysPresentProblem(daysPresent);
    if (daysMessage) throw fail(400, daysMessage);
    if (!periodStart || !periodEnd) {
      throw fail(400, 'Select both the start and end dates for a credited period.');
    }
  }
  if (attendanceReference && attendanceReference.length > ATTENDANCE_REFERENCE_MAX) {
    throw fail(
      400,
      `Attendance reference must be ${ATTENDANCE_REFERENCE_MAX} characters or fewer.`
    );
  }

  return {
    leaveType,
    transactionType,
    period,
    // The Date & Action date follows the covered period when no explicit date
    // was sent, so the stored date and the range never disagree.
    dateTaken: effectiveDate || periodStart || null,
    periodStart,
    periodEnd,
    daysPresent: daysPresent === null ? null : Number(daysPresent.toFixed(2)),
    tableIIICredit: null,
    attendanceReference,
    earned: Number(earned.toFixed(3)),
    // FL/ML is NOT folded in here: the PARTICULARS day columns stay informational
    // and the ledger balance only ever reads earned - absence_with_pay. The
    // entry form writes the VL/FL days into the Vacation Leave absence before
    // saving, so an FL/ML leave still deducts Vacation Leave exactly once.
    absenceWithPay: Number(absenceWithPay.toFixed(3)),
    absenceWithoutPay,
    particulars,
    referenceNumber: referenceNumber || null,
    reason,
    ...days,
    particularDates: body.particularDates ?? body.particular_dates ?? null,
    particularRemarks: body.particularRemarks ?? body.particular_remarks ?? null,
  };
}

// A covered period may only be credited once per employee and leave type.
// Overlapping ranges would earn the same days twice, so the second one is
// rejected (voided rows no longer count).
async function assertCreditedPeriodAvailable(
  db,
  personnelId,
  leaveType,
  { startDate, endDate, excludeGroupId = null }
) {
  if (!startDate || !endDate) return;
  const params = [personnelId, leaveType];
  let sql = `SELECT l.period_start, l.period_end
               FROM employee_leave_ledger l
               JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
              WHERE ela.personnel_id = ? AND l.leave_type = ? AND l.voided_at IS NULL
                AND l.period_start IS NOT NULL AND l.period_end IS NOT NULL
                AND l.days_present IS NOT NULL`;
  if (excludeGroupId) {
    sql += ' AND l.entry_group_id <> ?';
    params.push(excludeGroupId);
  }
  const [rows] = await db.query(sql, params);
  for (const row of rows) {
    const from = dateOnly(row.period_start);
    const to = dateOnly(row.period_end);
    if (from && to && startDate <= to && from <= endDate) {
      throw fail(
        400,
        `This covered period overlaps an already credited period (${from} to ${to}).`
      );
    }
  }
}

// The attendance-like records the HRIS actually holds: the employee's leave
// ledger rows for the covered month (no biometric attendance feed exists).
// Voided rows are excluded so the same absence is never counted twice.
async function loadAttendanceRows(db, personnelId, period) {
  const [rows] = await db.query(
    `SELECT l.leave_ledger_id, l.leave_type, l.period,
            l.absence_with_pay, l.absence_without_pay,
            l.date_taken, l.period_start, l.period_end
       FROM employee_leave_ledger l
       JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
      WHERE ela.personnel_id = ? AND l.period = ? AND l.voided_at IS NULL`,
    [personnelId, period]
  );
  return rows;
}

// The client's days present is never trusted: it is re-derived from the same
// leave records the UI read. An unverifiable figure (free-text LWOP, no Table
// III step) is not enforced - the UI already reports it as unverified.
async function assertDaysPresentMatchesRecords(db, personnelId, entry) {
  if (!entry.periodStart || !entry.periodEnd || entry.daysPresent === null) return;
  const rows = await loadAttendanceRows(db, personnelId, periodOf(entry.periodStart));
  const derived = attendanceForPeriod({
    startDate: entry.periodStart,
    endDate: entry.periodEnd,
    rows,
  });
  if (!derived.verified) return;
  if (Math.abs(Number(entry.daysPresent) - derived.daysPresent) > 0.001) {
    throw fail(
      400,
      `Days present does not match the recorded leave for this period (calculated ${derived.daysPresent.toFixed(2)}). Reopen the covered period to recalculate.`
    );
  }
}

// The Table III value is exact: Vacation Leave earned must equal the reference
// credit while the employee has no VL credits left, and the existing monthly
// credit while credits remain.
function assertTableIIICredit(entry, credit, daysPresent) {
  const expected = credit.expectedEarned;
  if (Math.abs(Number(entry.earned) - expected) > 0.0005) {
    throw fail(
      400,
      credit.eligible
        ? `Vacation Leave earned must match the reference (${expected.toFixed(3)}) for ${Number(daysPresent).toFixed(2)} days present.`
        : `Vacation Leave earned must be the standard monthly credit (${expected.toFixed(3)}) while the employee still has Vacation Leave credits.`
    );
  }
}

// `excludeLedgerId` leaves the edited line out of the sum, so a correction
// validates the replacement amount against the credits that line does not
// already hold - the original deduction is never counted twice.
async function balanceForAccount(db, leaveAccountId, { excludeLedgerId = null } = {}) {
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(earned - absence_with_pay), 0) AS balance
       FROM employee_leave_ledger
      WHERE leave_account_id = ? AND voided_at IS NULL${
        excludeLedgerId ? ' AND leave_ledger_id <> ?' : ''
      }`,
    excludeLedgerId ? [leaveAccountId, excludeLedgerId] : [leaveAccountId]
  );
  return Number(Number(row.balance).toFixed(3));
}

// A leave balance is independent and can never go below zero: a deduction that
// exceeds the credits available for its own leave type is rejected instead of
// borrowing from the other type.
function assertBalanceAllows(leaveType, available, earned, absenceWithPay) {
  const projected = Number((available + earned - absenceWithPay).toFixed(3));
  if (projected < 0) {
    const label = LEAVE_TYPE_LABELS[leaveType] || leaveType;
    throw fail(
      400,
      `Insufficient ${label} balance. Available credits: ${available.toFixed(3)} days.`
    );
  }
  return projected;
}

// Wellness Leave and SPL keep their annual allowance in
// leave_type_entitlements, so the day count recorded on an entry is validated
// against what is left of that allowance for the reporting year. `excludeGroupId`
// leaves the entry being corrected out of the used total, so its original days
// are not counted twice.
async function assertAnnualDaysAvailable(
  db,
  personnelId,
  period,
  column,
  requestedDays,
  { excludeGroupId = null } = {}
) {
  const days = amount(requestedDays);
  if (days === null || days <= 0) return;
  const year = String(period || '').slice(0, 4);
  if (!/^\d{4}$/.test(year)) return;

  const entitlement = (await loadEntitlements(db)).find((item) => item.daysColumn === column);
  if (!entitlement) return;

  const used = await usedDays(db, personnelId, column, year, { excludeGroupId });
  const available = Number((entitlement.total - used).toFixed(3));
  if (Number(days.toFixed(3)) > available) {
    throw fail(
      400,
      `Insufficient ${entitlement.label} balance. Available credits: ${available.toFixed(3)} days.`
    );
  }
}

async function lockAccount(db, personnelId, leaveType) {
  await ensureLeaveAccounts(db, personnelId);
  const [[account]] = await db.query(
    `SELECT leave_account_id
       FROM employee_leave_accounts
      WHERE personnel_id = ? AND leave_type = ?
      FOR UPDATE`,
    [personnelId, leaveType]
  );
  return account?.leave_account_id;
}

async function currentAccountBalances(db, personnelId) {
  const [rows] = await db.query(
    `SELECT ela.leave_type,
            COALESCE(SUM(l.earned - l.absence_with_pay), 0) AS balance
       FROM employee_leave_accounts ela
       LEFT JOIN employee_leave_ledger l
         ON l.leave_account_id = ela.leave_account_id AND l.voided_at IS NULL
      WHERE ela.personnel_id = ?
      GROUP BY ela.leave_type`,
    [personnelId]
  );
  const balances = { vl: 0, sl: 0 };
  for (const row of rows) {
    balances[row.leave_type.toLowerCase()] = Number(Number(row.balance).toFixed(3));
  }
  return balances;
}

// A grouped inline entry can carry a VL line and an SL line. Each line is
// normalized with the shared fields (date, particulars, reference, reason) and
// its own transaction type: absences make it a deduction, credits alone an
// adjustment. A single-line payload keeps working exactly as before.
function deriveTransactionType(line) {
  const absences = amount(line.absenceWithPay ?? line.absence_with_pay ?? 0) || 0;
  // A remark in ABS UND W/O PAY is still an absence, even though it is not a
  // number: it must not turn the line into a credit adjustment.
  return absences > 0 ||
    hasAbsenceRemarks(line.absenceWithoutPay ?? line.absence_without_pay)
    ? 'LEAVE_DEDUCTION'
    : 'ADJUSTMENT';
}

function normalizeEntryLines(body) {
  const lines = Array.isArray(body.lines) ? body.lines : null;
  if (!lines) {
    const transactionType = String(
      body.transactionType || body.transaction_type || ''
    ).toUpperCase();
    return [
      normalizeEntryPayload(body, { requireReason: transactionType === 'ADJUSTMENT' }),
    ];
  }

  if (!lines.length) throw fail(400, 'Add at least one leave line.');
  if (lines.length > LEAVE_TYPES.length) {
    throw fail(400, 'A leave entry can hold one VL and one SL line.');
  }

  const prepared = lines.map((line) => ({
    ...body,
    ...line,
    transactionType:
      String(line.transactionType || line.transaction_type || '').toUpperCase() ||
      deriveTransactionType(line),
  }));

  const seen = new Set();
  for (const line of prepared) {
    const leaveType = String(line.leaveType || line.leave_type || '').toUpperCase();
    if (seen.has(leaveType)) {
      throw fail(400, 'Each leave type can appear only once in an entry.');
    }
    seen.add(leaveType);
  }

  const requireReason = prepared.some(
    (line) => String(line.transactionType).toUpperCase() === 'ADJUSTMENT'
  );
  return prepared.map((line) => normalizeEntryPayload(line, { requireReason }));
}

function writeLeaveAudit(req, employee, record) {
  logEmployeeEvent({
    personnelId: employee.personnel_id,
    employeeName: employeeName(employee),
    action: record.transactionType === 'ADJUSTMENT'
      ? 'added leave ledger adjustment'
      : 'added leave ledger entry',
    oldValue: null,
    newValue: `${record.leaveType} ${record.transactionType} ${record.period}`.slice(0, 255),
    actor: resolveAuditActor(req.user),
  }).catch(() => {});
}

// =========================================================================
// GET /employees/:id/leave-ledger
// =========================================================================
exports.getEmployeeLeaveLedger = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireEligibleEmployee(pool, req.params.id);
    await connection.beginTransaction();
    await ensureLeaveAccounts(connection, req.params.id);
    // The ledger is manual: nothing is credited on read unless the automatic
    // sweep is explicitly enabled (LEAVE_AUTO_ACCRUAL). The UNIQUE
    // (account, accrual period) key makes a repeated call a no-op.
    if (autoAccrualEnabled()) {
      await ensureAccrualsForEmployee(connection, req.params.id, {
        throughPeriod: currentPeriod(),
      });
    }
    await connection.commit();

    const rows = await loadLedgerRows(pool, req.params.id);
    const todayPeriod = currentPeriod();
    let year = req.query.year ? String(req.query.year) : null;
    if (year && !/^\d{4}$/.test(year)) {
      return res.status(400).json({ error: 'Year must be a four-digit value.' });
    }
    const years = [...new Set(rows.map((row) => row.period.slice(0, 4)))].sort().reverse();
    if (!year) year = years[0] || todayPeriod.slice(0, 4);
    if (!years.includes(year)) years.unshift(year);

    const view = ledgerResponse(rows, { year, todayPeriod });
    const recordsByYear = { ...view.recordsByYear };
    recordsByYear[year] = recordsByYear[year] || [];

    res.json({
      employeeId: employee.personnel_id,
      employeeName: employeeName(employee),
      year: Number(year),
      currentPeriod: todayPeriod,
      asOf: cutoffForYear(year, todayPeriod),
      years,
      records: view.records,
      recordsByYear,
      summary: view.summary,
      // Separate from the VL/SL balances: configured annual allowances and the
      // days recorded against them for this year.
      // The overview reuses the ledger's own summary for the reporting year, so
      // its VL/SL remaining figures can never disagree with the table or cards.
      annualOverview: await annualLeaveOverview(pool, req.params.id, year, view.summary),
      accounts: await accountsWithBalances(pool, req.params.id, cutoffForYear(year, todayPeriod)),
    });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('get_leave_ledger_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not load the leave ledger. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// GET /employees/:id/leave-balance
// =========================================================================
// =========================================================================
// GET /employees/:id/leave-attendance?startDate=&endDate=
//
// Days present for a covered period, derived from the employee's leave records
// (the only attendance-like source in this schema). Used by the covered-period
// picker to fill Days Present automatically.
// =========================================================================
exports.getEmployeeLeaveAttendance = async (req, res) => {
  try {
    const employee = await requireEligibleEmployee(pool, req.params.id);
    const startDate = String(req.query.startDate || req.query.start_date || '').trim();
    const endDate = String(req.query.endDate || req.query.end_date || '').trim();
    const problem = rangeProblem(startDate, endDate, periodOf(startDate));
    if (!startDate || !endDate || problem) {
      return res
        .status(400)
        .json({ error: problem || 'Select both the start and end dates.' });
    }
    const rows = await loadAttendanceRows(
      pool,
      employee.personnel_id,
      periodOf(startDate)
    );
    res.json({
      employeeId: employee.personnel_id,
      ...attendanceForPeriod({ startDate, endDate, rows }),
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('get_leave_attendance_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not calculate the days present. Please try again.' });
  }
};

exports.getEmployeeLeaveBalance = async (req, res) => {
  try {
    await requireEligibleEmployee(pool, req.params.id);
    const year = req.query.year ? String(req.query.year) : null;
    if (year && !/^\d{4}$/.test(year)) {
      return res.status(400).json({ error: 'Year must be a four-digit value.' });
    }
    res.json(await summaryResponse(pool, req.params.id, year));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('get_leave_balance_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not load the leave balance. Please try again.' });
  }
};

// =========================================================================
// GET /employees/leave-entitlements
// PUT /employees/leave-entitlements/:code
//
// The yearly allowances behind the Annual Leave Overview. Values are
// maintained in Settings; the ledger reads them through annualOverview.
// =========================================================================
exports.getLeaveEntitlements = async (req, res) => {
  try {
    res.json({ entitlements: await loadEntitlements(pool) });
  } catch (err) {
    log.error('get_leave_entitlements_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load leave entitlements.' });
  }
};

exports.updateLeaveEntitlement = async (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  const raw = req.body.annualDays ?? req.body.annual_days;
  const days = Number(raw);
  if (raw === undefined || raw === null || raw === '' || !Number.isFinite(days)) {
    return res.status(400).json({ error: 'Enter a valid annual entitlement.' });
  }
  if (days < 0 || days > MAX_ENTITLEMENT_DAYS) {
    return res.status(400).json({ error: 'Annual entitlement is out of the allowed range.' });
  }

  try {
    const [result] = await pool.query(
      `UPDATE leave_type_entitlements
          SET annual_days = ?, updated_by = ?
        WHERE leave_code = ?`,
      [Number(days.toFixed(3)), resolveAuditActor(req.user), code]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Leave category not found.' });
    }
    await logSystemEvent({
      action: 'leave entitlement updated',
      description: `Updated leave entitlement for ${code} to ${days} days.`,
      actor: resolveAuditActor(req.user),
    });
    const entitlement = (await loadEntitlements(pool)).find((row) => row.code === code);
    res.json({ message: 'Leave entitlement saved.', entitlement });
  } catch (err) {
    log.error('update_leave_entitlement_failed', { code, error: formatError(err) });
    res.status(500).json({ error: 'Could not save the leave entitlement.' });
  }
};

// =========================================================================
// POST /employees/:id/leave-ledger
// =========================================================================
exports.createLeaveLedgerEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    // Under an active suspension, leave entries whose period overlaps the
    // suspension window are blocked; unrelated months stay editable. The gate
    // runs before payload validation so an attempt during suspension is always
    // reported as suspension-restricted rather than as a validation error.
    const activeSuspension = await getActiveSuspension(req.params.id, connection);
    if (activeSuspension) {
      const lines = Array.isArray(req.body && req.body.lines) ? req.body.lines : null;
      let blocking = true;
      if (lines && lines.length) {
        blocking = lines.some((line) => {
          const period = line.period || line.periodStart || (req.body && req.body.period);
          const start = line.periodStart || (period ? `${period}-01` : null);
          const end = line.periodEnd || (period ? `${period}-28` : null);
          if (!start) return true;
          return isRangeInSuspension(start, end, activeSuspension);
        });
      } else {
        const period = req.body && (req.body.period || req.body.periodStart);
        if (period) {
          const start = (req.body && req.body.periodStart) || `${period}-01`;
          const end = (req.body && req.body.periodEnd) || `${period}-28`;
          blocking = isRangeInSuspension(start, end, activeSuspension);
        }
      }
      if (blocking) {
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }

    const employee = await requireEligibleEmployee(connection, req.params.id);
    const entries = normalizeEntryLines(req.body);
    // Re-check against the normalized entries (covers single-line payloads).
    if (activeSuspension) {
      const blocking = entries.some((entry) => {
        const start = entry.periodStart || `${entry.period}-01`;
        const end = entry.periodEnd || `${entry.period}-28`;
        return isRangeInSuspension(start, end, activeSuspension);
      });
      if (blocking) {
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }

    await connection.beginTransaction();
    // Wellness Leave and SPL are capped by their annual allowance, not by the
    // VL/SL balances; FL/ML is already a Vacation Leave deduction. The check runs
    // before anything is written, so the new row is never counted as used yet.
    for (const entry of entries) {
      await assertAnnualDaysAvailable(
        connection,
        employee.personnel_id,
        entry.period,
        'vl_fl_days',
        entry.vlFlDays
      );
      await assertAnnualDaysAvailable(
        connection,
        employee.personnel_id,
        entry.period,
        'wl_days',
        entry.wlDays
      );
      await assertAnnualDaysAvailable(
        connection,
        employee.personnel_id,
        entry.period,
        'spl_days',
        entry.splDays
      );
    }

    // One entry group keeps the VL and SL lines of the same inline row on one
    // table row; a single-line entry gets its own group id exactly as before.
    const groupId = crypto.randomUUID();
    const inserted = [];
    for (const entry of entries) {
      const leaveAccountId = await lockAccount(connection, employee.personnel_id, entry.leaveType);
      if (!leaveAccountId) throw fail(400, 'This employee has no leave account for that leave type.');
      // The client's projected balance is never trusted: the available credits
      // are read from this account under the same lock, and a deduction larger
      // than them is rejected before anything is written.
      const available = await balanceForAccount(connection, leaveAccountId);
      // Monetization is only allowed while the balance stays above 3 days, and
      // a monetization of more than 10 days needs a written reason.
      if (String(entry.particulars || '').trim() === 'Monetization') {
        const monetizedDays = Number(entry.absenceWithPay || 0);
        if (available <= 3) {
          throw fail(400, 'Monetization requires a balance above 3 days.');
        }
        if (available - monetizedDays <= 3) {
          throw fail(400, 'Monetization must leave a balance above 3 days.');
        }
        if (
          monetizedDays > 10 &&
          (!entry.absenceWithoutPay ||
            String(entry.absenceWithoutPay).trim().length < 5)
        ) {
          throw fail(
            400,
            'A reason of at least 5 characters is required when monetizing more than 10 days.'
          );
        }
      }
      assertBalanceAllows(entry.leaveType, available, entry.earned, entry.absenceWithPay);

      // Table III applies to Vacation Leave only, and only while the employee
      // has no VL credit left. The client's lookup is never trusted.
      if (entry.leaveType === 'VL' && entry.daysPresent !== null) {
        const credit = vlCreditFor({
          daysPresent: entry.daysPresent,
          vlBalanceBefore: available,
          startDate: entry.periodStart,
          endDate: entry.periodEnd,
        });
        if (credit) {
          assertTableIIICredit(entry, credit, entry.daysPresent);
          entry.tableIIICredit = credit.tableIIICredit;
        }
      }
      if (entry.daysPresent !== null) {
        await assertCreditedPeriodAvailable(
          connection,
          employee.personnel_id,
          entry.leaveType,
          { startDate: entry.periodStart, endDate: entry.periodEnd }
        );
        if (entry.leaveType === 'VL') {
          await assertDaysPresentMatchesRecords(connection, employee.personnel_id, entry);
        }
      }

      const [result] = await connection.query(
        `INSERT INTO employee_leave_ledger
           (leave_account_id, leave_type, transaction_type, entry_group_id, period,
            particulars, earned, absence_with_pay, absence_without_pay,
            date_taken, reference_number, created_by,
            vl_fl_days, vl_days, ut_days, sl_days, spl_days, wl_days, others_days,
            period_start, period_end, days_present, table_iii_credit,
            attendance_reference, particular_dates)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          leaveAccountId,
          entry.leaveType,
          entry.transactionType,
          groupId,
          entry.period,
          entry.particulars,
          entry.earned,
          entry.absenceWithPay,
          entry.absenceWithoutPay,
          entry.dateTaken,
          entry.referenceNumber,
          resolveAuditActor(req.user),
          entry.vlFlDays,
          entry.vlDays,
          entry.utDays,
          entry.slDays,
          entry.splDays,
          entry.wlDays,
          entry.othersDays,
          entry.periodStart,
          entry.periodEnd,
          entry.daysPresent,
          entry.tableIIICredit,
          entry.attendanceReference,
          particularDatesJson(entry),
        ]
      );
      inserted.push({ ...entry, leaveLedgerId: result.insertId });
    }

    const balances = await currentAccountBalances(connection, employee.personnel_id);
    await connection.commit();
    publish('leave.created', { id: inserted[0].leaveLedgerId, userId: employee.personnel_id });

    for (const entry of inserted) writeLeaveAudit(req, employee, entry);
    log.info('create_leave_ledger_entry', {
      employeeId: employee.personnel_id,
      lines: inserted.length,
      leaveTypes: inserted.map((entry) => entry.leaveType),
      period: inserted[0].period,
    });

    res.status(201).json({
      message: 'Leave ledger entry saved.',
      leaveLedgerId: inserted[0].leaveLedgerId,
      leaveLedgerIds: inserted.map((entry) => entry.leaveLedgerId),
      balance: balances[inserted[0].leaveType.toLowerCase()],
      balances,
      entry: inserted[0],
      entries: inserted,
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('create_leave_ledger_entry_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not save the leave ledger entry. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// PUT /employees/:id/leave-ledger/:entryId
// =========================================================================

// =========================================================================
// PUT /employees/:id/leave-ledger/:entryId — edit a manually entered line
//
// A typo (wrong particulars, a wrong day count, a wrong date) is corrected
// IN PLACE, and the values before the edit are written to
// employee_leave_ledger_audit — the same pattern the Service Record module
// uses for its corrections, so the original numbers are never lost.
//
// Monthly accrual rows are generated by the system and are NOT editable
// here: their period is what makes the accrual idempotent. Post an
// adjustment for those.
// =========================================================================
exports.updateLeaveLedgerEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireEligibleEmployee(connection, req.params.id);
    const b = req.body;
    const activeSuspension = await getActiveSuspension(req.params.id, connection);
    if (activeSuspension) {
      const period = b.period || b.periodStart;
      if (!period) {
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
      const start = b.periodStart || `${period}-01`;
      const end = b.periodEnd || `${period}-28`;
      if (isRangeInSuspension(start, end, activeSuspension)) {
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }
    const reason = String(b.reason ?? '').trim();
    if (reason.length < 5) {
      return res.status(400).json({ error: 'A reason is required to edit a leave ledger entry.' });
    }

    // A UI entry can hold both a VL and an SL line under one group id. The
    // optional ledgerId targets one of those lines; the group id still scopes
    // the query to this employee's entry, so it cannot reach another record.
    const ledgerId = Number(b.ledgerId);
    const targetLine = Number.isInteger(ledgerId) && ledgerId > 0;
    await connection.beginTransaction();
    const [originals] = await connection.query(
      `SELECT l.*, ela.personnel_id
         FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ? AND l.entry_group_id = ?${targetLine ? ' AND l.leave_ledger_id = ?' : ''}
        FOR UPDATE`,
      targetLine
        ? [employee.personnel_id, req.params.entryId, ledgerId]
        : [employee.personnel_id, req.params.entryId]
    );

    if (!originals.length) throw fail(404, 'Leave ledger entry not found.');
    if (originals.length > 1) {
      throw fail(400, 'This entry holds both VL and SL rows. Open the leave type you want to edit.');
    }
    const original = originals[0];
    const isAccrual = original.transaction_type === 'ACCRUAL';

    const leaveType = String(b.leaveType || original.leave_type).toUpperCase();
    if (!LEAVE_TYPES.includes(leaveType)) {
      throw fail(400, 'Select a valid leave type (VL or SL).');
    }
    if (leaveType !== original.leave_type) {
      throw fail(400, 'The leave type cannot be changed on an existing entry. Post a separate entry instead.');
    }

    // A cleared date is a real value (blank), so it is only replaced by the
    // stored date when the request did not carry the field at all.
    const hasDate =
      Object.prototype.hasOwnProperty.call(b, 'effectiveDate') ||
      Object.prototype.hasOwnProperty.call(b, 'date_taken');
    const dateTaken = String(
      (hasDate ? (b.effectiveDate ?? b.date_taken ?? '') : original.date_taken) ?? ''
    ).trim() || null;
    if (dateTaken && !/^\d{4}-\d{2}-\d{2}$/.test(dateTaken)) {
      throw fail(400, 'Enter a valid date taken.');
    }
    // An accrual row's period is what makes the monthly credit idempotent
    // (UNIQUE account + accrual period), so its date cannot be moved.
    if (isAccrual && dateTaken && periodOf(dateTaken) !== original.period) {
      throw fail(400, 'The month of a monthly accrual cannot be changed. Post an adjustment instead.');
    }
    // The Period dropdown saves the reporting month directly; a typed date is
    // the action date and only supplies the period when none was selected.
    const requestedPeriod = String(b.period ?? '').trim();
    const period = isAccrual
      ? original.period
      : /^\d{4}-\d{2}$/.test(requestedPeriod)
        ? requestedPeriod
        : dateTaken
          ? periodOf(dateTaken)
          : original.period;

    // Covered period / days present. A field the request does not carry keeps
    // its stored value; a cleared field stays cleared.
    const providedStart = hasField(b, 'periodStart', 'period_start');
    const providedEnd = hasField(b, 'periodEnd', 'period_end');
    const providedDays = hasField(b, 'daysPresent', 'days_present');
    const periodStart = providedStart
      ? optionalDate(b, 'periodStart', 'period_start')
      : dateOnly(original.period_start);
    const periodEnd = providedEnd
      ? optionalDate(b, 'periodEnd', 'period_end')
      : dateOnly(original.period_end);
    let daysPresent = providedDays
      ? optionalCreditDays(b, 'daysPresent', 'days_present') ?? null
      : original.days_present === null || original.days_present === undefined
        ? null
        : Number(original.days_present);
    if (daysPresent !== null) {
      const daysMessage = daysPresentProblem(daysPresent);
      if (daysMessage) throw fail(400, daysMessage);
      daysPresent = Number(daysPresent.toFixed(2));
    }
    const rangeMessage = rangeProblem(periodStart, periodEnd, period);
    if (rangeMessage) throw fail(400, rangeMessage);
    if (daysPresent !== null && !(periodStart && periodEnd)) {
      throw fail(400, 'Select both the start and end dates for a credited period.');
    }
    const attendanceReference = hasField(
      b,
      'attendanceReference',
      'attendance_reference'
    )
      ? optionalAttendanceReference(b) ?? null
      : original.attendance_reference ?? null;
    if (attendanceReference && attendanceReference.length > ATTENDANCE_REFERENCE_MAX) {
      throw fail(
        400,
        `Attendance reference must be ${ATTENDANCE_REFERENCE_MAX} characters or fewer.`
      );
    }
    const providedParticularDates =
      hasField(b, 'particularDates', 'particular_dates') ||
      hasField(b, 'particularRemarks', 'particular_remarks');
    let particularDatesStored = original.particular_dates ?? null;
    if (providedParticularDates) {
      const dates =
        b.particularDates ??
        b.particular_dates?.dates ??
        b.particular_dates?.particularDates ??
        (typeof b.particular_dates === 'object' ? b.particular_dates : {}) ??
        {};
      const remarks =
        b.particularRemarks ??
        b.particular_dates?.remarks ??
        b.particular_dates?.particularRemarks ??
        {};
      particularDatesStored = particularDatesJson({ particularDates: dates, particularRemarks: remarks });
    }
    // The Date & Action date follows the covered period when the request does
    // not carry its own date.
    const finalDateTaken = hasDate ? dateTaken : periodStart || dateTaken;

    // The replacement amount is validated against the line's own account with
    // this row left out, so the original deduction is accounted for once and
    // the balance can never be pushed below zero by a correction.
    const leaveAccountId = await lockAccount(connection, employee.personnel_id, leaveType);
    if (!leaveAccountId) throw fail(400, 'This employee has no leave account for that leave type.');
    const available = await balanceForAccount(connection, leaveAccountId, {
      excludeLedgerId: original.leave_ledger_id,
    });

    const earned = amount(b.earned ?? original.earned);
    const absenceWithPay = amount(b.absenceWithPay ?? b.absence_with_pay ?? original.absence_with_pay);
    const hasRemarks =
      Object.prototype.hasOwnProperty.call(b, 'absenceWithoutPay') ||
      Object.prototype.hasOwnProperty.call(b, 'absence_without_pay');
    const absenceWithoutPay = absenceRemarks(
      hasRemarks
        ? (b.absenceWithoutPay ?? b.absence_without_pay)
        : original.absence_without_pay
    );
    if (earned === null || absenceWithPay === null) {
      throw fail(400, 'Enter valid leave amounts.');
    }
    if (absenceWithPay < 0) {
      throw fail(400, 'Absence days must not be negative.');
    }
    for (const value of [earned, absenceWithPay]) {
      if (Math.abs(value) > MAX_AMOUNT) throw fail(400, 'Leave amount is out of the allowed range.');
    }

    // Table III is recomputed server-side for Vacation Leave only when the
    // covered period itself is being edited (or the row has no credit recorded
    // yet). An unrelated edit (particulars, remarks) keeps the credit that was
    // recorded at the time - eligibility now is not the eligibility then.
    const rangeChanged = providedStart || providedEnd || providedDays;
    let tableIIICreditValue =
      original.table_iii_credit === null || original.table_iii_credit === undefined
        ? null
        : Number(original.table_iii_credit);
    if (
      leaveType === 'VL' &&
      daysPresent !== null &&
      (rangeChanged || tableIIICreditValue === null)
    ) {
      const credit = vlCreditFor({
        daysPresent,
        vlBalanceBefore: available,
        startDate: periodStart,
        endDate: periodEnd,
      });
      if (credit) {
        assertTableIIICredit({ earned }, credit, daysPresent);
        tableIIICreditValue = credit.tableIIICredit;
      }
    }

    const particulars = String(b.particulars ?? original.particulars ?? '').trim();
    if (!particulars) throw fail(400, 'Particulars are required.');
    if (particulars.length > 255) throw fail(400, 'Particulars must be 255 characters or fewer.');

    const referenceNumber = String(
      b.referenceNumber ?? b.reference ?? original.reference_number ?? ''
    ).trim();
    if (referenceNumber.length > 100) {
      throw fail(400, 'Reference number must be 100 characters or fewer.');
    }

    // undefined means "not sent", so an edit that only touches the line keeps
    // the stored PARTICULARS day counts.
    const days = {};
    for (const [camel, column, options] of PARTICULARS_DAYS) {
      if (options?.text) {
        const parsed = optionalRemarks(b, camel, column);
        days[camel] = parsed === undefined ? (original[column] ?? null) : parsed;
        continue;
      }
      const parsed = optionalDays(b, camel, column);
      days[camel] = parsed === undefined ? nullableAmount(original[column]) : parsed;
    }

    const oldValues = {
      period: original.period,
      particulars: original.particulars,
      dateTaken: original.date_taken,
      periodStart: dateOnly(original.period_start),
      periodEnd: dateOnly(original.period_end),
      daysPresent:
        original.days_present === null || original.days_present === undefined
          ? null
          : Number(original.days_present),
      tableIIICredit:
        original.table_iii_credit === null || original.table_iii_credit === undefined
          ? null
          : Number(original.table_iii_credit),
      attendanceReference: original.attendance_reference ?? null,
      referenceNumber: original.reference_number,
      earned: Number(original.earned),
      absenceWithPay: Number(original.absence_with_pay),
      absenceWithoutPay: original.absence_without_pay ?? null,
      vlFlDays: nullableAmount(original.vl_fl_days),
      vlDays: nullableAmount(original.vl_days),
      utDays: nullableAmount(original.ut_days),
      slDays: nullableAmount(original.sl_days),
      splDays: nullableAmount(original.spl_days),
      wlDays: nullableAmount(original.wl_days),
      othersDays: nullableAmount(original.others_days),
    };
    const newValues = {
      period,
      particulars,
      dateTaken: finalDateTaken,
      periodStart,
      periodEnd,
      daysPresent,
      tableIIICredit: tableIIICreditValue,
      attendanceReference,
      referenceNumber: referenceNumber || null,
      earned: Number(earned.toFixed(3)),
      absenceWithPay: Number(absenceWithPay.toFixed(3)),
      absenceWithoutPay,
      ...days,
    };
    if (JSON.stringify(oldValues) === JSON.stringify(newValues)) {
      throw fail(400, 'No change was entered for this edit.');
    }

    if (rangeChanged && daysPresent !== null) {
      await assertCreditedPeriodAvailable(
        connection,
        employee.personnel_id,
        leaveType,
        {
          startDate: periodStart,
          endDate: periodEnd,
          excludeGroupId: req.params.entryId,
        }
      );
      if (leaveType === 'VL') {
        await assertDaysPresentMatchesRecords(connection, employee.personnel_id, {
          periodStart,
          periodEnd,
          daysPresent,
        });
      }
    }
    assertBalanceAllows(leaveType, available, newValues.earned, newValues.absenceWithPay);
    if (!isAccrual) {
      await assertAnnualDaysAvailable(
        connection,
        employee.personnel_id,
        newValues.period,
        'vl_fl_days',
        newValues.vlFlDays,
        { excludeGroupId: req.params.entryId }
      );
      await assertAnnualDaysAvailable(
        connection,
        employee.personnel_id,
        newValues.period,
        'wl_days',
        newValues.wlDays,
        { excludeGroupId: req.params.entryId }
      );
      await assertAnnualDaysAvailable(
        connection,
        employee.personnel_id,
        newValues.period,
        'spl_days',
        newValues.splDays,
        { excludeGroupId: req.params.entryId }
      );
    }

    if (activeSuspension) {
      const checkStart = periodStart || `${period}-01`;
      const checkEnd = periodEnd || `${period}-28`;
      if (isRangeInSuspension(checkStart, checkEnd, activeSuspension)) {
        await connection.rollback();
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }

    await connection.query(
      `UPDATE employee_leave_ledger
          SET period = ?, particulars = ?, date_taken = ?, reference_number = ?,
              earned = ?, absence_with_pay = ?, absence_without_pay = ?,
              vl_fl_days = ?, vl_days = ?, ut_days = ?, sl_days = ?, spl_days = ?, wl_days = ?, others_days = ?,
              period_start = ?, period_end = ?, days_present = ?,
              table_iii_credit = ?, attendance_reference = ?,
              particular_dates = ?
        WHERE leave_ledger_id = ?`,
      [
        newValues.period,
        newValues.particulars,
        newValues.dateTaken,
        newValues.referenceNumber,
        newValues.earned,
        newValues.absenceWithPay,
        newValues.absenceWithoutPay,
        days.vlFlDays,
        days.vlDays,
        days.utDays,
        days.slDays,
        days.splDays,
        days.wlDays,
        days.othersDays,
        newValues.periodStart,
        newValues.periodEnd,
        newValues.daysPresent,
        newValues.tableIIICredit,
        newValues.attendanceReference,
        particularDatesStored,
        original.leave_ledger_id,
      ]
    );

    // A grouped VL+SL row shows one PARTICULARS block, so its five day counts
    // are kept identical on every line of the entry.
    await connection.query(
      `UPDATE employee_leave_ledger
          SET vl_fl_days = ?, vl_days = ?, ut_days = ?, sl_days = ?, spl_days = ?, wl_days = ?, others_days = ?,
              period_start = ?, period_end = ?, days_present = ?, attendance_reference = ?,
              particular_dates = ?
        WHERE entry_group_id = ?`,
      [
        days.vlFlDays,
        days.vlDays,
        days.utDays,
        days.slDays,
        days.splDays,
        days.wlDays,
        days.othersDays,
        newValues.periodStart,
        newValues.periodEnd,
        newValues.daysPresent,
        newValues.attendanceReference,
        particularDatesStored,
        req.params.entryId,
      ]
    );

    // The audit row keeps the values as they were before the edit.
    await connection.query(
      `INSERT INTO employee_leave_ledger_audit
         (leave_ledger_id, personnel_id, action, old_values, new_values, reason, performed_by)
       VALUES (?, ?, 'edited', ?, ?, ?, ?)`,
      [
        original.leave_ledger_id,
        employee.personnel_id,
        JSON.stringify(oldValues),
        JSON.stringify(newValues),
        reason.slice(0, 255),
        resolveAuditActor(req.user),
      ]
    );

    const balance = await balanceForAccount(connection, leaveAccountId);
    await connection.commit();
    publish('leave.updated', { id: req.params.id, userId: employee.personnel_id });

    writeLeaveAudit(req, employee, {
      leaveType,
      transactionType: original.transaction_type,
      period: newValues.period,
      particulars: newValues.particulars,
    });
    log.info('edit_leave_ledger_entry', {
      employeeId: employee.personnel_id,
      leaveLedgerId: original.leave_ledger_id,
    });

    res.json({
      message: 'Leave ledger entry updated.',
      leaveLedgerId: original.leave_ledger_id,
      balance,
      entry: newValues,
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('edit_leave_ledger_entry_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not save the leave ledger entry. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// DELETE /employees/:id/leave-ledger/:entryId — remove an entry from the ledger
//
// The row is voided, not physically deleted: it leaves the ledger view and
// every balance sum, and the values before removal are written to
// employee_leave_ledger_audit with the required reason. That keeps the ledger
// id, the audit trail and the change-history pattern the module already uses.
// A UI row can group the VL and SL lines under one entry group, so deleting
// the row voids every line of that group.
// =========================================================================
exports.deleteLeaveLedgerEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const activeSuspension = await getActiveSuspension(req.params.id, connection);
    if (activeSuspension) {
      return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
    }
    const employee = await requireEligibleEmployee(connection, req.params.id);
    const reason = String(req.body?.reason ?? '').trim();
    if (reason.length < 5) {
      return res.status(400).json({ error: 'A reason is required to delete a leave ledger entry.' });
    }
    if (reason.length > 255) {
      return res.status(400).json({ error: 'The reason must be 255 characters or fewer.' });
    }

    await connection.beginTransaction();
    const [rows] = await connection.query(
      `SELECT l.*
         FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ? AND l.entry_group_id = ? AND l.voided_at IS NULL
        FOR UPDATE`,
      [employee.personnel_id, req.params.entryId]
    );
    if (!rows.length) {
      if (activeSuspension) {
        await connection.rollback();
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
      throw fail(404, 'Leave ledger entry not found.');
    }
    if (activeSuspension && rows.some((row) => isRangeInSuspension(row.period_start || `${row.period}-01`, row.period_end || `${row.period}-28`, activeSuspension))) {
      await connection.rollback();
      return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
    }

    const actor = resolveAuditActor(req.user);
    await connection.query(
      `UPDATE employee_leave_ledger
          SET voided_at = NOW(), voided_by = ?, void_reason = ?
        WHERE entry_group_id = ? AND voided_at IS NULL`,
      [actor, reason, req.params.entryId]
    );

    // One audit row per line, holding the values as they were before removal.
    for (const row of rows) {
      const values = {
        leaveType: row.leave_type,
        period: row.period,
        particulars: row.particulars,
        dateTaken: row.date_taken,
        referenceNumber: row.reference_number,
        earned: Number(row.earned),
        absenceWithPay: Number(row.absence_with_pay),
        absenceWithoutPay: row.absence_without_pay ?? null,
        vlFlDays: nullableAmount(row.vl_fl_days),
        vlDays: nullableAmount(row.vl_days),
        utDays: nullableAmount(row.ut_days),
        slDays: nullableAmount(row.sl_days),
        splDays: nullableAmount(row.spl_days),
        wlDays: nullableAmount(row.wl_days),
        othersDays: nullableAmount(row.others_days),
      };
      await connection.query(
        `INSERT INTO employee_leave_ledger_audit
           (leave_ledger_id, personnel_id, action, old_values, new_values, reason, performed_by)
         VALUES (?, ?, 'deleted', ?, NULL, ?, ?)`,
        [row.leave_ledger_id, employee.personnel_id, JSON.stringify(values), reason, actor]
      );
    }

    const balances = await currentAccountBalances(connection, employee.personnel_id);
    await connection.commit();
    // `leave.updated` is the event the realtime client already accepts, so
    // other signed-in sessions refetch the ledger without a new event type.
    publish('leave.updated', { id: employee.personnel_id, userId: employee.personnel_id });

    logEmployeeEvent({
      personnelId: employee.personnel_id,
      employeeName: employeeName(employee),
      action: 'deleted leave ledger entry',
      oldValue: `${rows.map((row) => row.leave_type).join('/')} ${rows[0].period}`.slice(0, 255),
      newValue: null,
      actor,
    }).catch(() => {});
    log.info('delete_leave_ledger_entry', {
      employeeId: employee.personnel_id,
      lines: rows.length,
    });

    res.json({
      message: 'Leave ledger entry deleted.',
      entryId: req.params.entryId,
      deleted: rows.length,
      balances,
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('delete_leave_ledger_entry_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not delete the leave ledger entry. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// GET /employees/:id/leave-ledger/:entryId/history
// =========================================================================
exports.getLeaveLedgerEntryHistory = async (req, res) => {
  try {
    const employee = await requireEligibleEmployee(pool, req.params.id);
    const [originals] = await pool.query(
      `SELECT l.leave_ledger_id
         FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ? AND l.entry_group_id = ?`,
      [employee.personnel_id, req.params.entryId]
    );
    if (!originals.length) return res.status(404).json({ error: 'Leave ledger entry not found.' });

    const ids = originals.map((row) => row.leave_ledger_id);
    const placeholders = ids.map(() => '?').join(',');

    // Corrections (an adjustment appended against the original row).
    const [rows] = await pool.query(
      `SELECT l.leave_ledger_id, l.leave_type, l.period, l.particulars, l.earned,
              l.absence_with_pay, l.absence_without_pay, l.corrects_ledger_id,
              l.created_by,
              DATE_FORMAT(l.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
         FROM employee_leave_ledger l
        WHERE l.corrects_ledger_id IN (${placeholders})
        ORDER BY l.created_at, l.leave_ledger_id`,
      ids
    );

    // Edits made in place (the audited trail of a corrected line).
    const [edits] = await pool.query(
      `SELECT a.audit_id, a.leave_ledger_id, a.action, a.old_values, a.new_values,
              a.reason, a.performed_by,
              DATE_FORMAT(a.performed_at, '%Y-%m-%d %H:%i:%s') AS performed_at
         FROM employee_leave_ledger_audit a
        WHERE a.leave_ledger_id IN (${placeholders})
        ORDER BY a.performed_at, a.audit_id`,
      ids
    );

    const history = [
      ...rows.map((row) => ({
        id: row.leave_ledger_id,
        at: row.created_at,
        reason: row.particulars,
        actor: row.created_by,
        leaveType: row.leave_type,
        period: row.period,
        earned: Number(row.earned),
        absenceWithPay: Number(row.absence_with_pay),
        absenceWithoutPay: row.absence_without_pay ?? null,
        correctsLedgerId: row.corrects_ledger_id,
        kind: 'correction',
      })),
      ...edits.map((row) => {
        // A deletion stores the values that were removed in old_values.
        const values = parseAuditValues(row.new_values || row.old_values);
        return {
          id: row.audit_id,
          at: row.performed_at,
          reason: row.reason,
          actor: row.performed_by,
          leaveType: values.leaveType || null,
          period: values.period || null,
          earned: Number(values.earned || 0),
          absenceWithPay: Number(values.absenceWithPay || 0),
          absenceWithoutPay: values.absenceWithoutPay ?? null,
          correctsLedgerId: row.leave_ledger_id,
          kind: row.action === 'deleted' ? 'deleted' : 'edit',
        };
      }),
    ].sort((a, b) => String(a.at).localeCompare(String(b.at)));

    res.json(history);
  } catch (err) {
    log.error('get_leave_entry_history_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not load the leave entry history. Please try again.' });
  }
};

// =========================================================================
// POST /employees/:id/leave-accrual
// =========================================================================
exports.createEmployeeLeaveAccrual = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireEligibleEmployee(connection, req.params.id);
    const period = String(req.body.period || currentPeriod());
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ error: 'Period must be in YYYY-MM format.' });
    }
    if (period > currentPeriod()) {
      return res.status(400).json({ error: 'Accruals cannot be posted for a future month.' });
    }
    if (!employee.hire_date) {
      return res.status(400).json({ error: 'Add a service record first so leave accrual can start from the date hired.' });
    }

    await connection.beginTransaction();
    const result = await ensureAccrualsForEmployee(connection, employee.personnel_id, {
      throughPeriod: period,
      monthOnly: true,
      actor: resolveAuditActor(req.user),
    });
    await connection.commit();
    if (result.created) publish('leave.updated', { id: employee.personnel_id });

    log.info('create_leave_accrual', {
      employeeId: employee.personnel_id,
      period,
      created: result.created,
    });
    res.json({
      message: result.created
        ? `Posted ${result.created} accrual transaction(s) for ${period}.`
        : `Accruals for ${period} already exist.`,
      period,
      created: result.created,
      balance: await currentAccountBalances(pool, employee.personnel_id),
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (err.status) return res.status(err.status).json({ error: err.message });
    log.error('create_leave_accrual_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not post the leave accrual. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// POST /employees/leave-accruals — idempotent batch for all eligible staff
// =========================================================================
exports.generateLeaveAccruals = async (req, res) => {
  try {
    const period = String(req.body?.period || currentPeriod());
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ error: 'Period must be in YYYY-MM format.' });
    }
    if (period > currentPeriod()) {
      return res.status(400).json({ error: 'Accruals cannot be posted for a future month.' });
    }

    const result = await ensureAllLeaveLedger(pool, {
      throughPeriod: period,
      actor: resolveAuditActor(req.user),
    });
    log.info('generate_leave_accruals', {
      period,
      employees: result.employees,
      created: result.accrualsCreated,
    });
    res.json({ period, ...result });
  } catch (err) {
    log.error('generate_leave_accruals_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not generate leave accruals. Please try again.' });
  }
};

// =========================================================================
// GET /employees/leave-ledger/summary
// =========================================================================
exports.getLeaveLedgerSummary = async (req, res) => {
  try {
    const year = req.query.year ? String(req.query.year) : null;
    if (year && !/^\d{4}$/.test(year)) {
      return res.status(400).json({ error: 'Year must be a four-digit value.' });
    }
    const todayPeriod = currentPeriod();
    const cutoff = cutoffForYear(year, todayPeriod);
    const [rows] = await pool.query(
      `SELECT p.personnel_id, p.first_name, p.middle_name, p.last_name, p.suffix_name,
              ela.leave_type,
              COALESCE(SUM(l.earned - l.absence_with_pay), 0) AS balance
         FROM personnel p
         JOIN official_employment oe ON oe.personnel_id = p.personnel_id
         JOIN employee_leave_accounts ela ON ela.personnel_id = p.personnel_id
         LEFT JOIN employee_leave_ledger l
           ON l.leave_account_id = ela.leave_account_id
          AND l.period <= ?
          AND l.voided_at IS NULL
        WHERE p.deleted_at IS NULL
        GROUP BY p.personnel_id, p.first_name, p.middle_name, p.last_name, p.suffix_name, ela.leave_type
        ORDER BY p.last_name, p.first_name`,
      [cutoff]
    );

    const byEmployee = new Map();
    for (const row of rows) {
      if (!byEmployee.has(row.personnel_id)) {
        byEmployee.set(row.personnel_id, {
          personnelId: row.personnel_id,
          fullName: [row.first_name, row.middle_name, row.last_name, row.suffix_name].filter(Boolean).join(' '),
          vl: 0,
          sl: 0,
        });
      }
      const employee = byEmployee.get(row.personnel_id);
      employee[row.leave_type.toLowerCase()] = Number(Number(row.balance).toFixed(3));
    }

    res.json({
      year: year ? Number(year) : null,
      asOf: cutoff,
      employees: [...byEmployee.values()],
    });
  } catch (err) {
    log.error('get_leave_summary_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load the leave summary. Please try again.' });
  }
};
