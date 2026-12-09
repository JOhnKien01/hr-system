// utils/mandatoryRetirementJob.js
//
// Automatic separation + archiving for mandatory retirees.
//
// The effective date is HR's explicitly confirmed
// personnel.mandatory_retirement_effective_date when one is recorded; otherwise
// it is derived from the recorded date of birth (65th birthday), so personnel
// monitored on the Dashboard actually get archived without anyone writing the
// column by hand. Optional Retirement (60–64) never reaches this code.
//
// Once processed, the record's retirement audit row is the one-shot marker: a
// later manual restore is never undone by the next hourly sweep, and a
// confirmed date is cleared as soon as it is used. The date itself remains on
// the closed service record's separation_date and in audit_log.
//
// The date is interpreted as the day mandatory retirement takes effect. The
// final day of service is the preceding calendar day:
//   Last Day of Service: August 26, 2026
//   Retirement Effective Date: August 27, 2026
//   Separation Cause: Retirement
//
// Philippines-calendar helpers and the shared personnel archive UPDATE keep
// this job aligned with the contract separation job and Archive action.

const pool = require('../config/db').pool;
const { createLogger, formatError } = require('./logger');
const { MODULES } = require('./auditLogger');
const { archivePersonnelRecord } = require('./personnelArchive');
const { loadRetirementSettings } = require('./retirementSettings');
const { philippineToday, philippineStamp } = require('./contractSeparationJob');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const crypto = require('crypto');
<<<<<<< HEAD
=======
const { sendNotificationEmail, dateOnly } = require('./notificationEmail');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

const log = createLogger('retirement');

const RETIREMENT_CAUSE = 'Retirement';
const RETIREMENT_ACTION = 'automatically archived due to mandatory retirement';
const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const MS_PER_DAY = 86400000;

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})/;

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

function dateOnlyString(value) {
  const timestamp = dateOnlyToUtcMs(value);
  return timestamp === null ? null : new Date(timestamp).toISOString().slice(0, 10);
}

function isDueForMandatoryRetirement(effectiveDate, today = philippineToday(), graceDays = 0) {
  const effective = dateOnlyToUtcMs(effectiveDate);
  const current = dateOnlyToUtcMs(today);
  if (effective === null || current === null) return false;
  const graceMs = (Number(graceDays) || 0) * MS_PER_DAY;
  return effective + graceMs <= current;
}

function lastDayOfService(effectiveDate) {
  const effective = dateOnlyToUtcMs(effectiveDate);
  return effective === null
    ? null
    : new Date(effective - MS_PER_DAY).toISOString().slice(0, 10);
}

// Active official personnel whose mandatory retirement date is on or before
// the Philippine current date. The confirmed column wins; without it the 65th
// birthday is used (MySQL's DATE_ADD clamps a Feb 29 birth to Feb 28), and a
// NULL date of birth simply never compares true, so the row is skipped.
const MANDATORY_RETIREMENT_AGE = 65;
const EFFECTIVE_DATE_SQL = `COALESCE(p.mandatory_retirement_effective_date, DATE_ADD(p.date_of_birth, INTERVAL ${MANDATORY_RETIREMENT_AGE} YEAR))`;
const EFFECTIVE_DATE_ISO_SQL = `DATE_FORMAT(${EFFECTIVE_DATE_SQL}, '%Y-%m-%d')`;

// The retirement audit row is the one-shot marker, so an already-retired (then
// manually restored) record is not archived again by the next sweep.
const NOT_ALREADY_RETIRED_SQL = `NOT EXISTS (
    SELECT 1 FROM audit_log retired
     WHERE retired.personnel_id = p.personnel_id
       AND retired.action = ?
  )`;

const DUE_MANDATORY_RETIREMENTS_SQL = `
  SELECT p.personnel_id AS employee_id,
         p.first_name, p.middle_name, p.last_name,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
         ${EFFECTIVE_DATE_ISO_SQL} AS retirement_effective_date,
         oe.official_employment_id,
         oe.plantilla_id,
         pl.item_number, pl.plantilla_year,
         pos.position_code, pos.position_title
    FROM personnel p
    JOIN official_employment oe ON oe.personnel_id = p.personnel_id
    LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
    LEFT JOIN positions pos ON pos.position_id = pl.position_id
   WHERE p.employment_type = 'Official'
     AND p.archived_at IS NULL
     AND p.trashed_at IS NULL
     AND p.deleted_at IS NULL
     AND ${EFFECTIVE_DATE_SQL} <= ?
     AND ${NOT_ALREADY_RETIRED_SQL}
   ORDER BY ${EFFECTIVE_DATE_SQL}, p.personnel_id`;

function retirementDetail({ effectiveDate, lastDay, processedAt }) {
  return `Mandatory retirement · effective ${effectiveDate} · last day ${lastDay} · separation cause ${RETIREMENT_CAUSE} · processed ${processedAt} (Asia/Manila)`.slice(0, 255);
}

async function retireOne(db, employee, { today, processedAt }) {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Re-read under lock: a concurrent Archive/Trash/restore or edit can
    // change the state after the candidate SELECT.
    const [records] = await connection.query(
      `SELECT p.personnel_id AS employee_id,
              p.employment_type,
              p.first_name, p.middle_name, p.last_name,
              CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
              p.mandatory_retirement_effective_date,
              ${EFFECTIVE_DATE_ISO_SQL} AS retirement_effective_date,
              p.archived_at, p.trashed_at, p.deleted_at,
              oe.official_employment_id,
              oe.plantilla_id,
              pl.item_number, pl.plantilla_year,
              pos.position_code, pos.position_title
         FROM personnel p
         JOIN official_employment oe ON oe.personnel_id = p.personnel_id
    LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
    LEFT JOIN positions pos ON pos.position_id = pl.position_id
        WHERE p.personnel_id = ?
          AND p.employment_type = 'Official'
          AND p.archived_at IS NULL
          AND p.trashed_at IS NULL
          AND p.deleted_at IS NULL
        FOR UPDATE`,
      [employee.employee_id]
    );

    const record = records[0];
    const effectiveDate = dateOnlyString(record?.retirement_effective_date);

    if (!record || !effectiveDate || !isDueForMandatoryRetirement(effectiveDate, today)) {
      await connection.rollback();
      return { status: 'skipped', reason: 'invalid_or_future_retirement_date' };
    }

    const lastDay = lastDayOfService(effectiveDate);
    const [openServiceRecords] = await connection.query(
      `SELECT sr.service_record_id, sr.date_from,
              sr.separation_cause, sr.separation_date
         FROM service_record sr
         JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
        WHERE oe.personnel_id = ?
          AND sr.voided_at IS NULL
          AND sr.date_to IS NULL
        ORDER BY sr.date_from DESC, sr.service_record_id DESC
        LIMIT 1
        FOR UPDATE`,
      [record.employee_id]
    );
    const serviceRecord = openServiceRecords[0];

    if (!serviceRecord) {
      await connection.rollback();
      return { status: 'skipped', reason: 'missing_open_service_record' };
    }

    if (String(serviceRecord.separation_cause ?? '').trim() || String(serviceRecord.separation_date ?? '').trim()) {
      await connection.rollback();
      return { status: 'skipped', reason: 'existing_separation_data' };
    }

    const serviceDateFrom = dateOnlyString(serviceRecord.date_from);
    if (serviceDateFrom && serviceDateFrom > lastDay) {
      await connection.rollback();
      return { status: 'skipped', reason: 'invalid_service_record_range' };
    }

    const [closed] = await connection.query(
      `UPDATE service_record
          SET date_to = ?,
              separation_date = ?,
              separation_cause = ?
        WHERE service_record_id = ?
          AND date_to IS NULL`,
      [lastDay, effectiveDate, RETIREMENT_CAUSE, serviceRecord.service_record_id]
    );

    if (Number(closed?.affectedRows || 0) !== 1) {
      throw new Error('Open service record changed during retirement processing.');
    }

    // The Archive action is shared. Vacating the plantilla is derived from
    // personnel.archived_at, so the historical official_employment row stays.
    const archivedRows = await archivePersonnelRecord(connection, record.employee_id);

    if (!archivedRows) {
      await connection.rollback();
      return { status: 'already_inactive', reason: null };
    }

    // A confirmed date is a one-shot instruction: clear it so a later manual
    // restore is not undone by the next sweep. A derived (date-of-birth) date
    // is never stored — its audit row above is what marks it processed.
    if (record.mandatory_retirement_effective_date) {
      const [dateCleared] = await connection.query(
        `UPDATE personnel
            SET mandatory_retirement_effective_date = NULL
          WHERE personnel_id = ?
            AND mandatory_retirement_effective_date = ?`,
        [record.employee_id, effectiveDate]
      );

      if (Number(dateCleared?.affectedRows || 0) !== 1) {
        throw new Error('Mandatory retirement trigger changed during retirement processing.');
      }
    }

    const fullName = String(record.full_name || `Employee #${record.employee_id}`).slice(0, 255);
    const detail = retirementDetail({ effectiveDate, lastDay, processedAt });

    await connection.query(
      `INSERT INTO audit_log (personnel_id, category, old_value, new_value, action, performed_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        record.employee_id,
        MODULES.employee,
        fullName,
        detail,
        RETIREMENT_ACTION,
        AUTOMATIC_ACTOR,
      ]
    );

    await connection.query(
      `INSERT INTO system_log (performed_by, action, description)
       VALUES (?, ?, ?)`,
      [
        AUTOMATIC_ACTOR,
        RETIREMENT_ACTION,
        `Retired and archived employee #${record.employee_id} (${fullName}) due to mandatory retirement effective ${effectiveDate}; last day ${lastDay}; cause ${RETIREMENT_CAUSE}.`.slice(0, 255),
      ]
    );

    await connection.commit();
    return {
      status: 'retired',
      retirement_effective_date: effectiveDate,
      last_day_of_service: lastDay,
      service_record_id: serviceRecord.service_record_id,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

<<<<<<< HEAD
async function processMandatoryRetirements({ db = pool, now = new Date(), logger = log } = {}) {
=======
async function processMandatoryRetirements({ db = pool, now = new Date(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  const settings = await loadRetirementSettings(db);
  const today = philippineToday(now);

  // Honor the configured execution time: only run once the Philippine clock
  // has reached it (the hourly scheduler may tick earlier).
  const stamp = philippineStamp(now);
  const currentTime = stamp.slice(11, 16); // "HH:MM"
  const executionTime = String(settings.execution_time || '00:00').slice(0, 5);

  const summary = {
    today,
    processedAt: stamp,
    scanned: 0,
    retired: 0,
    skipped: 0,
    failed: 0,
    employees: [],
    executionId: `retire_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    settings: { ...settings },
    disabled: !settings.enabled,
    notYetScheduled: settings.enabled && currentTime < executionTime,
  };

  if (!settings.enabled) {
    logger.info('mandatory_retirement_disabled', { today });
    return summary;
  }
  if (currentTime < executionTime) {
    logger.debug('mandatory_retirement_not_yet_scheduled', { currentTime, executionTime });
    return summary;
  }

  const processedAt = stamp;
  const executionId = summary.executionId;

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'mandatory_retirement',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_retirement_execution_start_failed', { error: formatError(err) });
  }

  // Grace period: archive only once effective_date + grace_days <= today.
  const graceDays = Number(settings.grace_period_days) || 0;
  const cutoffMs = dateOnlyToUtcMs(today) - graceDays * MS_PER_DAY;
  const cutoffDate = new Date(cutoffMs).toISOString().slice(0, 10);

  const [rows] = await db.query(DUE_MANDATORY_RETIREMENTS_SQL, [cutoffDate, RETIREMENT_ACTION]);
  summary.scanned = rows.length;

  for (const employee of rows) {
    if (!isDueForMandatoryRetirement(employee.retirement_effective_date, today, graceDays)) {
      summary.skipped += 1;
      continue;
    }

    try {
      const result = await retireOne(db, employee, { today, processedAt });

      if (result.status !== 'retired') {
        summary.skipped += 1;
        try {
          await recordMaintenanceExecutionDetail({
            executionId,
            actionPerformed: 'mandatory_retirement_check',
            personnelId: employee.employee_id,
            relatedRecordId: employee.employee_id?.toString(),
            relatedRecordType: 'personnel',
            reason: result.reason || result.status,
            success: false,
            db,
          });
        } catch (detailErr) {
          logger.error('record_retirement_detail_failed', { error: formatError(detailErr) });
        }
        logger.info('mandatory_retirement_skipped', {
          employeeId: employee.employee_id,
          reason: result.reason || result.status,
        });
        continue;
      }

      summary.retired += 1;
      summary.employees.push({
        employee_id: employee.employee_id,
        full_name: employee.full_name || null,
        retirement_effective_date: result.retirement_effective_date,
        last_day_of_service: result.last_day_of_service,
      });

      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'automatic_personnel_archiving_mandatory_retirement',
          personnelId: employee.employee_id,
          relatedRecordId: employee.employee_id?.toString(),
          relatedRecordType: 'personnel',
          reason: `Mandatory retirement effective ${result.retirement_effective_date}`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_retirement_detail_failed', { error: formatError(detailErr) });
      }

      logger.info('mandatory_retirement_archived', {
        employeeId: employee.employee_id,
        retirementEffectiveDate: result.retirement_effective_date,
        lastDayOfService: result.last_day_of_service,
        processedAt,
      });
    } catch (err) {
      summary.failed += 1;
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'automatic_personnel_archiving_mandatory_retirement',
          personnelId: employee.employee_id,
          relatedRecordId: employee.employee_id?.toString(),
          relatedRecordType: 'personnel',
          reason: `Mandatory retirement effective ${employee.retirement_effective_date}`,
          success: false,
          errorMessage: formatError(err).message,
          db,
        });
      } catch (detailErr) {
        logger.error('record_retirement_detail_failed', { error: formatError(detailErr) });
      }
      logger.error('mandatory_retirement_failed', {
        employeeId: employee.employee_id,
        retirementEffectiveDate: employee.retirement_effective_date,
        error: formatError(err),
      });
    }
  }

  const retiredThisRun = summary.employees;

  if (retiredThisRun.length > 0) {
<<<<<<< HEAD
=======
    let notification = null;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    try {
      const preview = retiredThisRun.slice(0, 3).map(p => p.full_name).filter(Boolean).join(', ');
      const more = retiredThisRun.length > 3 ? ` and ${retiredThisRun.length - 3} more` : '';
      const names = `${preview}${more}`.trim();
      const description = retiredThisRun.length === 1
        ? `${retiredThisRun[0].full_name} was automatically archived due to mandatory retirement.`
        : `${names} were automatically archived due to mandatory retirement.`;
<<<<<<< HEAD
      await createNotification({
=======
      notification = await createNotification({
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
        type: NOTIFICATION_TYPES.ARCHIVE,
        category: 'automatic_hr',
        title: 'Automatic Personnel Archiving',
        description: description,
        message: JSON.stringify({
          count: retiredThisRun.length,
          personnel: retiredThisRun.map(p => ({ personnel_id: p.employee_id, full_name: p.full_name }))
        }),
        icon: 'Archive',
        relatedRecordType: 'maintenance',
        relatedRecordId: executionId,
        reason: 'Mandatory retirement processing',
        dedupKey: `${NOTIFICATION_TYPES.ARCHIVE}:${today}`,
        db,
      });
    } catch (notifErr) {
      logger.error('create_retirement_notification_failed', { error: formatError(notifErr) });
    }
<<<<<<< HEAD
=======

    // Never re-mail a digest whose notification was a dedup no-op.
    const email = notification && notification.duplicate
      ? { sent: false }
      : await sendNotificationEmail({
      title: 'Automatic Personnel Archiving',
      intro: retiredThisRun.length === 1
        ? `${retiredThisRun[0].full_name} was automatically archived due to mandatory retirement.`
        : `${retiredThisRun.length} employees were automatically archived due to mandatory retirement.`,
      items: retiredThisRun.map((person) => ({
        name: person.full_name,
        detail: [
          person.retirement_effective_date ? `effective ${dateOnly(person.retirement_effective_date)}` : null,
          person.last_day_of_service ? `last day ${dateOnly(person.last_day_of_service)}` : null,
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
      jobType: 'mandatory_retirement',
      status: summary.failed > 0 && summary.retired === 0 ? 'failed' : 'completed',
      affectedCount: summary.retired,
      successCount: summary.retired,
      failedCount: summary.failed,
      summary,
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (execErr) {
    logger.error('record_retirement_execution_end_failed', { error: formatError(execErr) });
  }

  if (summary.retired > 0 || summary.failed > 0) {
    logger.info('mandatory_retirement_sweep', {
      today,
      scanned: summary.scanned,
      retired: summary.retired,
      skipped: summary.skipped,
      failed: summary.failed,
    });
  }

  return summary;
}

function sweepIntervalMs() {
  const configured = Number(process.env.MANDATORY_RETIREMENT_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 1000) return configured;
  return DEFAULT_SWEEP_INTERVAL_MS;
}

<<<<<<< HEAD
function startMandatoryRetirementScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
=======
function startMandatoryRetirementScheduler({ intervalMs = sweepIntervalMs(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('mandatory_retirement_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
<<<<<<< HEAD
      return await processMandatoryRetirements({ logger });
=======
      return await processMandatoryRetirements({ logger, mailer });
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (err) {
      logger.error('mandatory_retirement_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  runNow();
  logger.info('mandatory_retirement_scheduler_started', { intervalMs });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  RETIREMENT_CAUSE,
  RETIREMENT_ACTION,
  AUTOMATIC_ACTOR,
  DEFAULT_SWEEP_INTERVAL_MS,
  isDueForMandatoryRetirement,
  lastDayOfService,
  retirementDetail,
  processMandatoryRetirements,
  startMandatoryRetirementScheduler,
};
