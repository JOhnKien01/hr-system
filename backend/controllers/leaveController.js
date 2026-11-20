const crypto = require('crypto');
const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { resolveAuditActor } = require('../utils/auditActor');
const { logEmployeeEvent } = require('../utils/auditLogger');
const { publish } = require('../utils/realtime');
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

const log = createLogger('leave');

const TRANSACTION_TYPES = ['LEAVE_DEDUCTION', 'ADJUSTMENT'];
const MAX_AMOUNT = 9999999.999;

function amount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function employeeName(employee) {
  return [employee.first_name, employee.middle_name, employee.last_name]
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
         DATE_FORMAT(l.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
         DATE_FORMAT(l.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
         ela.personnel_id
    FROM employee_leave_ledger l
    JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
   WHERE ela.personnel_id = ?
   ORDER BY l.period, COALESCE(l.date_taken, l.period), l.leave_ledger_id`;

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
         ON l.leave_account_id = ela.leave_account_id AND l.period <= ?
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw fail(400, 'Enter a valid effective date.');
  }
  const period = periodOf(effectiveDate);
  if (!/^\d{4}-\d{2}$/.test(period)) {
    throw fail(400, 'Enter a valid effective date.');
  }

  const earned = amount(body.earned ?? (transactionType === 'ADJUSTMENT' ? body.adjustment : 0));
  if (earned === null) throw fail(400, 'Enter a valid adjustment amount.');
  if (transactionType === 'ADJUSTMENT' && earned === 0 && amount(body.absenceWithPay ?? body.absence_with_pay ?? 0) === 0 && amount(body.absenceWithoutPay ?? body.absence_without_pay ?? 0) === 0) {
    throw fail(400, 'Adjustment amount must not be zero.');
  }

  const absenceWithPay = amount(body.absenceWithPay ?? body.absence_with_pay ?? 0);
  const absenceWithoutPay = amount(body.absenceWithoutPay ?? body.absence_without_pay ?? 0);
  if (absenceWithPay === null || absenceWithoutPay === null) {
    throw fail(400, 'Absence days must be valid numbers.');
  }
  if (absenceWithPay < 0 || absenceWithoutPay < 0) {
    throw fail(400, 'Absence days must not be negative.');
  }
  if (transactionType === 'LEAVE_DEDUCTION' && absenceWithPay === 0 && absenceWithoutPay === 0 && earned === 0) {
    throw fail(400, 'Enter absence days or earned credits.');
  }

  for (const value of [earned, absenceWithPay, absenceWithoutPay]) {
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

  return {
    leaveType,
    transactionType,
    period,
    effectiveDate,
    earned: Number(earned.toFixed(3)),
    absenceWithPay: Number(absenceWithPay.toFixed(3)),
    absenceWithoutPay: Number(absenceWithoutPay.toFixed(3)),
    particulars,
    referenceNumber: referenceNumber || null,
    reason,
  };
}

async function balanceForAccount(db, leaveAccountId) {
  const [[row]] = await db.query(
    `SELECT COALESCE(SUM(earned - absence_with_pay), 0) AS balance
       FROM employee_leave_ledger
      WHERE leave_account_id = ?`,
    [leaveAccountId]
  );
  return Number(Number(row.balance).toFixed(3));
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
       LEFT JOIN employee_leave_ledger l ON l.leave_account_id = ela.leave_account_id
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
// POST /employees/:id/leave-ledger
// =========================================================================
exports.createLeaveLedgerEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireEligibleEmployee(connection, req.params.id);
    const entry = normalizeEntryPayload(req.body, {
      requireReason: String(req.body.transactionType || req.body.transaction_type || '').toUpperCase() === 'ADJUSTMENT',
    });

    await connection.beginTransaction();
    const leaveAccountId = await lockAccount(connection, employee.personnel_id, entry.leaveType);
    if (!leaveAccountId) throw fail(400, 'This employee has no leave account for that leave type.');

    const [result] = await connection.query(
      `INSERT INTO employee_leave_ledger
         (leave_account_id, leave_type, transaction_type, entry_group_id, period,
          particulars, earned, absence_with_pay, absence_without_pay,
          date_taken, reference_number, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        leaveAccountId,
        entry.leaveType,
        entry.transactionType,
        crypto.randomUUID(),
        entry.period,
        entry.particulars,
        entry.earned,
        entry.absenceWithPay,
        entry.absenceWithoutPay,
        entry.effectiveDate,
        entry.referenceNumber,
        resolveAuditActor(req.user),
      ]
    );

    const balance = await balanceForAccount(connection, leaveAccountId);
    await connection.commit();
    publish('leave.created', { id: result.insertId, userId: employee.personnel_id });

    writeLeaveAudit(req, employee, entry);
    log.info('create_leave_ledger_entry', {
      employeeId: employee.personnel_id,
      leaveType: entry.leaveType,
      transactionType: entry.transactionType,
      period: entry.period,
    });

    res.status(201).json({
      message: 'Leave ledger entry saved.',
      leaveLedgerId: result.insertId,
      balance,
      entry,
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

    const dateTaken = String(b.effectiveDate ?? b.date_taken ?? original.date_taken ?? '').trim() || null;
    if (dateTaken && !/^\d{4}-\d{2}-\d{2}$/.test(dateTaken)) {
      throw fail(400, 'Enter a valid date taken.');
    }
    // An accrual row's period is what makes the monthly credit idempotent
    // (UNIQUE account + accrual period), so its date cannot be moved.
    if (isAccrual && dateTaken && periodOf(dateTaken) !== original.period) {
      throw fail(400, 'The month of a monthly accrual cannot be changed. Post an adjustment instead.');
    }
    const period = isAccrual ? original.period : (dateTaken ? periodOf(dateTaken) : original.period);

    const earned = amount(b.earned ?? original.earned);
    const absenceWithPay = amount(b.absenceWithPay ?? b.absence_with_pay ?? original.absence_with_pay);
    const absenceWithoutPay = amount(b.absenceWithoutPay ?? b.absence_without_pay ?? original.absence_without_pay);
    if (earned === null || absenceWithPay === null || absenceWithoutPay === null) {
      throw fail(400, 'Enter valid leave amounts.');
    }
    if (absenceWithPay < 0 || absenceWithoutPay < 0) {
      throw fail(400, 'Absence days must not be negative.');
    }
    for (const value of [earned, absenceWithPay, absenceWithoutPay]) {
      if (Math.abs(value) > MAX_AMOUNT) throw fail(400, 'Leave amount is out of the allowed range.');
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

    const oldValues = {
      period: original.period,
      particulars: original.particulars,
      dateTaken: original.date_taken,
      referenceNumber: original.reference_number,
      earned: Number(original.earned),
      absenceWithPay: Number(original.absence_with_pay),
      absenceWithoutPay: Number(original.absence_without_pay),
    };
    const newValues = {
      period,
      particulars,
      dateTaken,
      referenceNumber: referenceNumber || null,
      earned: Number(earned.toFixed(3)),
      absenceWithPay: Number(absenceWithPay.toFixed(3)),
      absenceWithoutPay: Number(absenceWithoutPay.toFixed(3)),
    };
    if (JSON.stringify(oldValues) === JSON.stringify(newValues)) {
      throw fail(400, 'No change was entered for this edit.');
    }

    await connection.query(
      `UPDATE employee_leave_ledger
          SET period = ?, particulars = ?, date_taken = ?, reference_number = ?,
              earned = ?, absence_with_pay = ?, absence_without_pay = ?
        WHERE leave_ledger_id = ?`,
      [
        newValues.period,
        newValues.particulars,
        newValues.dateTaken,
        newValues.referenceNumber,
        newValues.earned,
        newValues.absenceWithPay,
        newValues.absenceWithoutPay,
        original.leave_ledger_id,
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

    const leaveAccountId = await lockAccount(connection, employee.personnel_id, leaveType);
    if (!leaveAccountId) throw fail(400, 'This employee has no leave account for that leave type.');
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
      `SELECT a.audit_id, a.leave_ledger_id, a.new_values, a.reason, a.performed_by,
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
        absenceWithoutPay: Number(row.absence_without_pay),
        correctsLedgerId: row.corrects_ledger_id,
        kind: 'correction',
      })),
      ...edits.map((row) => {
        const values = parseAuditValues(row.new_values);
        return {
          id: row.audit_id,
          at: row.performed_at,
          reason: row.reason,
          actor: row.performed_by,
          leaveType: values.leaveType || null,
          period: values.period || null,
          earned: Number(values.earned || 0),
          absenceWithPay: Number(values.absenceWithPay || 0),
          absenceWithoutPay: Number(values.absenceWithoutPay || 0),
          correctsLedgerId: row.leave_ledger_id,
          kind: 'edit',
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
      `SELECT p.personnel_id, p.first_name, p.middle_name, p.last_name,
              ela.leave_type,
              COALESCE(SUM(l.earned - l.absence_with_pay), 0) AS balance
         FROM personnel p
         JOIN official_employment oe ON oe.personnel_id = p.personnel_id
         JOIN employee_leave_accounts ela ON ela.personnel_id = p.personnel_id
         LEFT JOIN employee_leave_ledger l
           ON l.leave_account_id = ela.leave_account_id AND l.period <= ?
        WHERE p.deleted_at IS NULL
        GROUP BY p.personnel_id, p.first_name, p.middle_name, p.last_name, ela.leave_type
        ORDER BY p.last_name, p.first_name`,
      [cutoff]
    );

    const byEmployee = new Map();
    for (const row of rows) {
      if (!byEmployee.has(row.personnel_id)) {
        byEmployee.set(row.personnel_id, {
          personnelId: row.personnel_id,
          fullName: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '),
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
