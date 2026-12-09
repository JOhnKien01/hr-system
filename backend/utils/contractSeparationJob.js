// utils/contractSeparationJob.js
//
// Automatic separation + archiving for expired Contract of Service / Job Order
// personnel.
//
// The rules mirror the Contract of Service page's own expiration rules
// (frontend/src/utils/contractExpiration.js):
//
//   end date today / 1–3 calendar days away → expiring soon (orange row)
//   end date passed 1–2 days ago             → expired (red row), still active
//   end date 3 or more days ago              → separated ("Did Not Renew") + archived
//
// "Days" are calendar days on the Philippine date. The pool pins every MySQL
// session to +08:00 (config/db.js), so CURDATE()/NOW() already answer in
// Philippine time; the JS helpers below derive the same date through Intl, so
// the decision never depends on the server process's own clock zone.
//
// The sweep is idempotent. It only selects personnel that are still active
// (archived_at / trashed_at / deleted_at all NULL), and the archive UPDATE
// re-checks those columns, so a repeated or overlapping run archives nothing
// new and writes no second history entry. Nothing is ever deleted: archiving is
// the same soft state change POST /employees/:id/archive performs, which is why
// the record stays reachable from the existing Archive page.
//
// For COS/JO personnel the record's "employment status" is its contract type
// (contract_employment_types: Job Order / Contract of Service) — the system has
// no separate "Separated" employment status for contract staff, and
// employment_statuses only attaches to official service records. The existing
// representation of an inactive/separated contract employee is therefore the
// Archive (removed from the active list, record preserved) together with the
// separation reason recorded on the current contract_service_record row.

const pool = require('../config/db').pool;
const { createLogger, formatError } = require('./logger');
const { MODULES } = require('./auditLogger');
const { LATEST_CSR_JOIN } = require('./contractServiceRecord');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const crypto = require('crypto');
<<<<<<< HEAD
=======
const { sendNotificationEmail, dateOnly } = require('./notificationEmail');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

const log = createLogger('contracts');

const MANILA_TIME_ZONE = 'Asia/Manila';

// Whole days that must have elapsed after the contract's end date before the
// employee is separated automatically. The record shows the red expired warning
// 1–2 days after its end date and is archived on the third day.
const CONTRACT_GRACE_DAYS = 3;

const SEPARATION_REASON = 'Did Not Renew';

// Stored in audit_log.action so the History Logs page names the event.
const SEPARATION_ACTION = 'automatically separated expired contract (Did Not Renew)';

// Who the audit trail credits when no user triggered the change.
const AUTOMATIC_ACTOR = 'System (automatic)';

// How often the sweep re-checks expired contracts. A contract is due the moment
// its end date is CONTRACT_GRACE_DAYS days in the past, so an hourly tick
// separates it within an hour of that date rolling over; the startup run catches
// anything that came due while the server was down.
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86400000;

// ── Philippine calendar dates ───────────────────────────────────────────────

function manilaParts(now) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: MANILA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const value = (type) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
  };
}

// Today's calendar date in the Philippines as "YYYY-MM-DD".
function philippineToday(now = new Date()) {
  const { year, month, day } = manilaParts(now);
  return `${year}-${month}-${day}`;
}

// "YYYY-MM-DD HH:mm" — the processing instant stamped into the history entry.
function philippineStamp(now = new Date()) {
  const { year, month, day, hour, minute } = manilaParts(now);
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

// "YYYY-MM-DD" (or a string starting with that date) to UTC-midnight ms.
// Returns null for anything that is not a real calendar date.
function dateOnlyToUtcMs(value) {
  const match = DATE_ONLY_RE.exec(String(value ?? '').trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return timestamp;
}

// Whole calendar days since the contract end date (0 = ends today, negative =
// still running). null when the date is missing or malformed.
function daysSinceContractEnd(endDate, today = philippineToday()) {
  const end = dateOnlyToUtcMs(endDate);
  const current = dateOnlyToUtcMs(today);

  if (end === null || current === null) return null;

  return Math.round((current - end) / MS_PER_DAY);
}

// True once CONTRACT_GRACE_DAYS whole days have passed since the end date: a
// contract that ended today (0), yesterday (1) or two days ago (2) is not due;
// on the third day after its end date the record is separated and archived
// immediately.
function isDueForAutomaticSeparation(endDate, today = philippineToday()) {
  const days = daysSinceContractEnd(endDate, today);
  return days !== null && days >= CONTRACT_GRACE_DAYS;
}

// ── Selection ───────────────────────────────────────────────────────────────

// Active COS/JO personnel whose CURRENT contract period ends at least
// CONTRACT_GRACE_DAYS days in the past (current date_to <= today − 3). The
// database pre-filters (CURDATE() is the Philippine date because the session
// is pinned to +08:00); isDueForAutomaticSeparation() is the final gate for
// every row, so a clock difference can only delay a separation by one sweep —
// never cause an early one.
const DUE_CONTRACTS_SQL = `
  SELECT p.personnel_id AS employee_id,
         p.first_name, p.middle_name, p.last_name,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
         cet.type_name AS contract_type,
         cinf.contract_information_id,
         cur.contract_service_record_id,
         cur.date_from AS engagement_date,
         cur.date_to AS separation_date,
         cur.separation_cause AS separation_cause
  FROM personnel p
  JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
  JOIN contract_information cinf
    ON cinf.contract_information_id = ce.contract_information_id
  ${LATEST_CSR_JOIN}
  LEFT JOIN contract_employment_types cet
    ON cet.contract_employment_type_id = COALESCE(cur.contract_employment_type_id, ce.contract_employment_type_id)
  WHERE p.archived_at IS NULL
    AND p.trashed_at IS NULL
    AND p.deleted_at IS NULL
    AND cur.date_to IS NOT NULL
    AND cur.date_to <= DATE_SUB(CURDATE(), INTERVAL ? DAY)
  ORDER BY cur.date_to, p.personnel_id`;

// ── History entry ───────────────────────────────────────────────────────────

function buildHistoryDetail({
  contractType,
  engagementDate,
  separationDate,
  reason,
  reasonRecorded,
  existingReason,
  processedAt,
}) {
  const type = contractType || 'Contract of Service';
  const start = engagementDate ? String(engagementDate).slice(0, 10) : 'not recorded';
  const end = separationDate ? String(separationDate).slice(0, 10) : 'not recorded';

  const parts = [
    type,
    `${start} – ${end}`,
    reason,
    `effective ${end}`,
    `processed ${processedAt} (Asia/Manila)`,
  ];

  // A reason a user already recorded is never overwritten; say so, so the
  // history explains why this entry does not say "Did Not Renew".
  if (!reasonRecorded && existingReason) {
    parts.push(`existing reason kept: ${existingReason}`);
  }

  return parts.join(' · ').slice(0, 255);
}

// ── One employee ────────────────────────────────────────────────────────────

// Separates and archives a single employee inside its own transaction.
// Returns { status: 'separated' | 'already_inactive', reason }.
async function separateOne(db, employee, { processedAt }) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // Same soft state change the Archive action performs. The WHERE clause is
    // the idempotency guard: a record already archived / trashed / deleted is
    // left untouched, so a second sweep (or a concurrent one) is a no-op.
    const [archived] = await connection.query(
      `UPDATE personnel
       SET archived_at = NOW(), trashed_at = NULL, deleted_at = NULL
       WHERE personnel_id = ?
         AND archived_at IS NULL
         AND trashed_at IS NULL
         AND deleted_at IS NULL`,
      [employee.employee_id]
    );

    if (!archived.affectedRows) {
      await connection.rollback();
      return { status: 'already_inactive', reason: null };
    }

    const existingReason = String(employee.separation_cause ?? '').trim();
    let reason = existingReason;
    let reasonRecorded = false;

    // Record "Did Not Renew" only when no reason is on file — an existing
    // reason (from the profile, an import, or a previous run) always wins.
    // The contract's own end date stays the effective separation date.
    if (!existingReason) {
      await connection.query(
        `UPDATE contract_service_record
         SET separation_cause = ?
         WHERE contract_service_record_id = ?
           AND (separation_cause IS NULL OR TRIM(separation_cause) = '')`,
        [SEPARATION_REASON, employee.contract_service_record_id]
      );
      reason = SEPARATION_REASON;
      reasonRecorded = true;
    }

    const detail = buildHistoryDetail({
      contractType: employee.contract_type,
      engagementDate: employee.engagement_date,
      separationDate: employee.separation_date,
      reason,
      reasonRecorded,
      existingReason,
      processedAt,
    });

    // Employee-scoped history entry (audit_log), the same table the History
    // Logs page and the contract profile's history read from. personnel_id
    // keeps the employee ID, old_value the name, new_value the full event.
    await connection.query(
      `INSERT INTO audit_log (personnel_id, category, old_value, new_value, action, performed_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        employee.employee_id,
        MODULES.contract,
        String(employee.full_name || `Employee #${employee.employee_id}`).slice(0, 255),
        detail,
        SEPARATION_ACTION,
        AUTOMATIC_ACTOR,
      ]
    );

    await connection.commit();
    return { status: 'separated', reason };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

// ── Sweep ───────────────────────────────────────────────────────────────────

// One full pass. Returns a summary so a caller (test, script or the scheduler)
// can report exactly what happened.
<<<<<<< HEAD
async function processExpiredContracts({ db = pool, now = new Date(), logger = log } = {}) {
=======
async function processExpiredContracts({ db = pool, now = new Date(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  const today = philippineToday(now);
  const processedAt = philippineStamp(now);
  const executionId = `contract_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  const summary = {
    today,
    processedAt,
    scanned: 0,
    separated: 0,
    skipped: 0,
    failed: 0,
    employees: [],
    executionId,
  };

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'contract_expiration',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_contract_execution_start_failed', { error: formatError(err) });
  }

  const [rows] = await db.query(DUE_CONTRACTS_SQL, [CONTRACT_GRACE_DAYS]);
  summary.scanned = rows.length;

  for (const employee of rows) {
    if (!isDueForAutomaticSeparation(employee.separation_date, today)) {
      summary.skipped += 1;
      continue;
    }

    try {
      const result = await separateOne(db, employee, { processedAt });

      if (result.status === 'already_inactive') {
        summary.skipped += 1;
        try {
          await recordMaintenanceExecutionDetail({
            executionId,
            actionPerformed: 'contract_expiration_check',
            personnelId: employee.employee_id,
            relatedRecordId: employee.contract_service_record_id?.toString(),
            relatedRecordType: 'contract_service_record',
            reason: 'Already inactive/archived',
            success: false,
            db,
          });
        } catch (detailErr) {
          logger.error('record_contract_detail_failed', { error: formatError(detailErr) });
        }
        continue;
      }

      summary.separated += 1;
      summary.employees.push({
        employee_id: employee.employee_id,
        full_name: employee.full_name || null,
        contract_type: employee.contract_type || null,
        engagement_date: employee.engagement_date || null,
        separation_date: employee.separation_date || null,
        reason: result.reason,
      });

      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'contract_expiration_update',
          personnelId: employee.employee_id,
          relatedRecordId: employee.contract_service_record_id?.toString(),
          relatedRecordType: 'contract_service_record',
          reason: `Contract expired - ${result.reason}`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_contract_detail_failed', { error: formatError(detailErr) });
      }

      logger.info('contract_auto_separated', {
        employeeId: employee.employee_id,
        contractType: employee.contract_type || null,
        separationDate: employee.separation_date,
        reason: result.reason,
        processedAt,
      });
    } catch (err) {
      summary.failed += 1;
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'contract_expiration_update',
          personnelId: employee.employee_id,
          relatedRecordId: employee.contract_service_record_id?.toString(),
          relatedRecordType: 'contract_service_record',
          reason: `Contract expiration processing failed`,
          success: false,
          errorMessage: formatError(err).message,
          db,
        });
      } catch (detailErr) {
        logger.error('record_contract_detail_failed', { error: formatError(detailErr) });
      }
      logger.error('contract_auto_separation_failed', {
        employeeId: employee.employee_id,
        separationDate: employee.separation_date,
        error: formatError(err),
      });
    }
  }

  // System-level trace of the pass, best-effort: an audit failure must never
  // abort the sweep or hide the employee-level entries that already committed.
  if (summary.separated > 0) {
<<<<<<< HEAD
=======
    let notification = null;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    try {
      await db.query(
        'INSERT INTO system_log (performed_by, action, description) VALUES (?, ?, ?)',
        [
          AUTOMATIC_ACTOR,
          'automatically separated expired contracts',
          `Separated and archived ${summary.separated} contract record(s) as "Did Not Renew" (Philippine date ${today}).`,
        ]
      );
    } catch (err) {
      logger.error('contract_separation_system_log_failed', { error: formatError(err) });
    }

    try {
      const preview = summary.employees.slice(0, 3).map(p => p.full_name).filter(Boolean).join(', ');
      const more = summary.employees.length > 3 ? ` and ${summary.employees.length - 3} more` : '';
      const names = `${preview}${more}`.trim();
      const description = summary.employees.length === 1
        ? `${summary.employees[0].full_name}'s contract reached its expiration date and was updated.`
        : `${names}' contracts reached their expiration dates and were updated.`;
<<<<<<< HEAD
      await createNotification({
=======
      notification = await createNotification({
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
        type: NOTIFICATION_TYPES.CONTRACT_EXPIRATION,
        category: 'automatic_hr',
        title: 'Contract Expiration',
        description: description,
        message: JSON.stringify({
          count: summary.separated,
          personnel: summary.employees.map(p => ({ personnel_id: p.employee_id, full_name: p.full_name }))
        }),
        icon: 'FileClock',
        relatedRecordType: 'maintenance',
        relatedRecordId: executionId,
        reason: 'Expired contracts processed',
        dedupKey: `${NOTIFICATION_TYPES.CONTRACT_EXPIRATION}:${today}`,
        db,
      });
    } catch (notifErr) {
      logger.error('create_contract_notification_failed', { error: formatError(notifErr) });
    }
<<<<<<< HEAD
=======

    // Never re-mail a digest whose notification was a dedup no-op.
    const email = notification && notification.duplicate
      ? { sent: false }
      : await sendNotificationEmail({
      title: 'Contract Expiration',
      intro: summary.employees.length === 1
        ? `${summary.employees[0].full_name}'s contract reached its expiration date and was updated.`
        : `${summary.separated} contracts reached their expiration dates and were updated.`,
      items: summary.employees.map((person) => ({
        name: person.full_name,
        detail: [
          person.contract_type,
          person.engagement_date ? `engaged ${dateOnly(person.engagement_date)}` : null,
        ].filter(Boolean).join(' · '),
      })),
      db,
      mailer,
      logger,
    });
    summary.emailed = email.sent ? 1 : 0;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  }

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'contract_expiration',
      status: summary.failed > 0 && summary.separated === 0 ? 'failed' : 'completed',
      affectedCount: summary.separated,
      successCount: summary.separated,
      failedCount: summary.failed,
      summary,
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (execErr) {
    logger.error('record_contract_execution_end_failed', { error: formatError(execErr) });
  }

  if (summary.separated > 0 || summary.failed > 0) {
    logger.info('contract_separation_sweep', {
      today,
      scanned: summary.scanned,
      separated: summary.separated,
      skipped: summary.skipped,
      failed: summary.failed,
    });
  }

  return summary;
}

// ── Scheduler ───────────────────────────────────────────────────────────────

function sweepIntervalMs() {
  const configured = Number(process.env.CONTRACT_SEPARATION_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 1000) return configured;
  return DEFAULT_SWEEP_INTERVAL_MS;
}

// Starts the recurring sweep. Runs once immediately (so a server restart
// catches up on everything that came due while it was down), then on an
// interval. Overlapping ticks are dropped: the previous pass must finish first,
// and the sweep itself is idempotent even if two processes run it at once.
<<<<<<< HEAD
function startContractSeparationScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
=======
function startContractSeparationScheduler({ intervalMs = sweepIntervalMs(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('contract_separation_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
<<<<<<< HEAD
      return await processExpiredContracts({ logger });
=======
      return await processExpiredContracts({ logger, mailer });
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (err) {
      logger.error('contract_separation_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  // Never keep the process alive just for the timer (the HTTP server does
  // that); stopping is explicit for scripts and tests.
  if (typeof timer.unref === 'function') timer.unref();

  runNow();

  logger.info('contract_separation_scheduler_started', { intervalMs });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  CONTRACT_GRACE_DAYS,
  SEPARATION_REASON,
  SEPARATION_ACTION,
  AUTOMATIC_ACTOR,
  DEFAULT_SWEEP_INTERVAL_MS,
  philippineToday,
  philippineStamp,
  daysSinceContractEnd,
  isDueForAutomaticSeparation,
  buildHistoryDetail,
  processExpiredContracts,
  startContractSeparationScheduler,
};
