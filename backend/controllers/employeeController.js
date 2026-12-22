const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { MODULES, actionMethod, actionSeverity, shortName, logEmployeeEvent, logSystemEvent } = require('../utils/auditLogger');
const { PlantillaConflictError, findPlantillaOccupant, plantillaConflictMessage } = require('../utils/plantillaGuard');
const { LATEST_CSR_JOIN } = require('../utils/contractServiceRecord');
const { resolveAuditActor } = require('../utils/auditActor');
const { ensureLeaveAccounts } = require('../utils/leaveLedger');
const { parsePagination } = require('../utils/pagination');
const { publish } = require('../utils/realtime');
const { rejectActiveSuspension } = require('../utils/suspensionGuard');
const { attachTags } = require('../utils/personnelTags');

const log = createLogger('employee');

// In-process idempotency ledger for intentional suspension creations. The
// key is supplied by the Add Suspension form per submission; repeats with the
// same key return the original successful response instead of inserting again.
const suspensionIdempotencyCache = new Map();

// =========================================================================
// HELPERS
// =========================================================================

// Normalizes a salary value into a number (strips commas) or null.
function nullableSalary(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const normalized = String(value).replace(/,/g, '').trim();
  const numericValue = Number(normalized);
  if (!Number.isFinite(numericValue)) throw new Error('Salary must be a valid numeric value');
  return numericValue;
}

function nullableDate(value) {
  return value && String(value).trim() ? value : null;
}

// Chooses the promotion baseline from an employee's service records (already
// ordered newest-first by the caller). The still-open record — the employee's
// current appointment — wins. When none is open (e.g. the employee's only
// record is a closed historical entry) the most recent record is used instead,
// so a personnel with a single valid service record can still be promoted.
// Returns null only when the employee has no service records at all, which is
// the sole ineligibility case for a promotion.
function selectPromotionBaseline(records) {
  if (!Array.isArray(records) || records.length === 0) return null;
  return records.find((record) => record.date_to == null) || records[0];
}

// Bulk import reports a message per failed row. Only our own, deliberately
// worded errors are safe to echo; a raw driver/SQL error would leak schema
// details into the response.
function safeBulkRowMessage(err) {
  if (err instanceof DuplicateTinError || err instanceof PlantillaConflictError) return err.message;
  if (err && err.expose === true) return err.message;
  return 'Could not save this row. Check the values and try again.';
}

// An Original Appointment is the record that establishes the employee's
// history: it can be corrected, but never voided, deleted or replaced.
const ORIGINAL_APPOINTMENT_PROTECTED_ERROR =
  "Original Appointment records are protected because they establish the employee's initial employment history. Use the authorized correction process if this record contains incorrect information.";

// Reconciliation can fail the plantilla vacancy rule when a void would return
// an employee to an item someone else now holds. Keep that a client-visible
// 409; every other reconciliation failure stays a generic 500 from the caller.
function reconciliationConflict(res, err) {
  if (err instanceof PlantillaConflictError || err?.status === 409) {
    return res.status(409).json({ error: err.message });
  }
  return null;
}

// Normalizes a TIN to its canonical stored form: digits only
// ("123-456-789" → "123456789"). Mirrors the frontend's normalizeTin() so a
// TIN entered with dashes can never collide with the same TIN entered
// without them, and so the database only ever holds the digits - the display
// format (129-687-942-000) is added by the frontend when it is shown.
function normalizeTin(value) {
  return value ? String(value).replace(/\D/g, '') : '';
}

// Pre-insert/pre-update uniqueness guard for TINs. Returns the duplicate
// employee's name (or true when the name can't be resolved) if another
// non-deleted personnel row already holds the same normalized TIN, else null.
// Runs inside the caller's connection/transaction so the check and the write
// commit or roll back together.
async function findDuplicateTin(connection, tin, excludePersonnelId = null) {
  const digits = normalizeTin(tin);
  if (!digits) return null; // empty/absent TIN is always allowed
  const params = [digits];
  let excludeClause = '';
  if (excludePersonnelId) {
    excludeClause = ' AND personnel_id <> ?';
    params.push(excludePersonnelId);
  }
  const [rows] = await connection.query(
    `SELECT personnel_id, first_name, middle_name, last_name, suffix_name
     FROM personnel
     WHERE deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL
       AND REPLACE(REPLACE(REPLACE(COALESCE(tin_number, ''), '-', ''), ' ', ''), ',', '') = ?${excludeClause}
     LIMIT 1`,
    params
  );
  if (!rows.length) return null;
  const row = rows[0];
  const fullName = [row.first_name, row.middle_name, row.last_name, row.suffix_name].filter(Boolean).join(' ');
  return fullName || true;
}

// Replaces an employee's eligibility with `value` (a free-text name).
//
// The reference row is reused when the exact name already exists, otherwise a
// new one is created — matching how the Add form has always stored it. Any
// previous link for the employee is dropped first, so one personnel row always
// maps to at most one eligibility. An empty/absent value clears the link
// without touching the shared reference table (other employees may use it).
// Runs on the caller's connection so it commits or rolls back with the write.
async function setEligibility(connection, personnelId, value) {
  await connection.query(
    'DELETE FROM personnel_eligibility WHERE personnel_id = ?',
    [personnelId]
  );

  const name = value && String(value).trim() ? String(value).trim() : null;
  if (!name) return;

  const [[existing]] = await connection.query(
    'SELECT eligibility_id FROM eligibility WHERE eligibility_name = ?',
    [name]
  );

  let eligibilityId = existing?.eligibility_id;
  if (!eligibilityId) {
    const [created] = await connection.query(
      'INSERT INTO eligibility (eligibility_name) VALUES (?)',
      [name]
    );
    eligibilityId = created.insertId;
  }

  await connection.query(
    'INSERT INTO personnel_eligibility (personnel_id, eligibility_id) VALUES (?, ?)',
    [personnelId, eligibilityId]
  );
}

// Builds the friendly duplicate-TIN validation error message.
function duplicateTinError(duplicate) {
  return typeof duplicate === 'string' && duplicate
    ? `This TIN is already registered to employee "${duplicate}".`
    : 'This TIN is already registered to another employee.';
}

// Custom error used for duplicate-TIN rejections so callers can respond with
// 409 (conflict) instead of a generic 500.
class DuplicateTinError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DuplicateTinError';
  }
}

// Service-record join that selects the employee's CURRENT appointment row:
// the still-open record ("Present") first, else the most recent record by
// its effective dates. Mirrors selectPromotionBaseline above — MAX(service_
// record_id) cannot be used because "Add Previous Service Record" inserts
// historical rows with newer ids, which would serve the old position /
// salary / status to the profile. Every consumer of sr.* (profile, lists,
// dashboard) joins through this fragment so they all agree.
const currentServiceRecordJoin = `
  LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
    AND sr.service_record_id = COALESCE(
      (
        SELECT service_record_id
        FROM service_record
        WHERE official_employment_id = oe.official_employment_id
          AND voided_at IS NULL
          AND date_from <= CURDATE()
          AND (date_to IS NULL OR date_to >= CURDATE())
        ORDER BY (date_to IS NULL) DESC, date_from DESC, service_record_id DESC
        LIMIT 1
      ),
      (
        SELECT service_record_id
        FROM service_record
        WHERE official_employment_id = oe.official_employment_id
          AND voided_at IS NULL
          AND date_from <= CURDATE()
        ORDER BY date_from DESC, service_record_id DESC
        LIMIT 1
      )
    )`;

// =========================================================================
// STEP DERIVATION
//
// The current step is a personnel action, not a free-standing counter, so it
// is derived from the service-record history on read instead of trusting the
// official_employment.step column alone (that separate counter drifts out of
// step with the history when records are seeded or bulk-loaded without the
// increment flow — e.g. a ladder that ends at Step 8 while the column says 1).
//
// The history records every step action in the closed record's
// separation_cause column (the value that survived the previous period):
//   "Step N"                          — action effective at that record's own
//                                       date_from: the period STARTING there
//                                       is at Step N.
//   "Step Increment (Step X → Step Y)" — app-written close cause; the action
//                                       takes effect the day after date_to,
//                                       when the follow-up record begins.
//   "Promotion"                        — a new position starts its own ladder
//                                       at Step 1, effective the day after
//                                       date_to (same rule the increment
//                                       flow applies when writing it).
// Everything else (EO/NBC salary tranches, Transfer, Orig. Appt., …) never
// moves the step. The step of the CURRENT record is the LATEST such action
// effective on or before the current record's start date — never the highest
// number seen anywhere in the history.
//
// derivedStepSql is the SQL twin used by employeeQuery; deriveCurrentStep
// is the JS twin used by the increment flow so validation and display
// always agree.
// =========================================================================

const derivedStepSql = `COALESCE(
  (
    SELECT v.step_val
    FROM (
      SELECT
        CASE
          WHEN r.personnel_action_type = 'STEP_INCREMENT'
            OR (r.personnel_action_type = 'APPOINTMENT' AND TRIM(r.separation_cause) REGEXP '^[Ss][Tt][Ee][Pp][[:space:]]+[0-9]+$')
            OR (r.personnel_action_type IS NULL AND TRIM(r.separation_cause) REGEXP '^[Ss][Tt][Ee][Pp][[:space:]]+[0-9]+$')
            THEN r.date_from
          WHEN r.personnel_action_type = 'STEP_INCREMENT'
            OR (r.personnel_action_type IS NULL AND TRIM(r.separation_cause) LIKE 'Step Increment (Step %→ Step %)')
            THEN DATE_ADD(r.date_to, INTERVAL 1 DAY)
          WHEN r.personnel_action_type = 'PROMOTION'
            OR (r.personnel_action_type IS NULL AND TRIM(r.separation_cause) = 'Promotion')
            THEN DATE_ADD(r.date_to, INTERVAL 1 DAY)
        END AS eff,
        CASE
          WHEN r.personnel_action_type = 'PROMOTION'
            THEN 1
          WHEN (r.personnel_action_type = 'STEP_INCREMENT' OR r.personnel_action_type = 'APPOINTMENT')
             AND TRIM(r.separation_cause) REGEXP '^[Ss][Tt][Ee][Pp][[:space:]]+[0-9]+$'
            THEN CAST(SUBSTRING_INDEX(TRIM(r.separation_cause), ' ', -1) AS UNSIGNED)
          WHEN r.personnel_action_type = 'STEP_INCREMENT'
             AND TRIM(r.separation_cause) LIKE 'Step Increment (Step %→ Step %)'
            THEN CAST(SUBSTRING_INDEX(LOWER(r.separation_cause), '→ step ', -1) AS UNSIGNED)
          WHEN r.personnel_action_type IS NULL AND TRIM(r.separation_cause) REGEXP '^[Ss][Tt][Ee][Pp][[:space:]]+[0-9]+$'
            THEN CAST(SUBSTRING_INDEX(TRIM(r.separation_cause), ' ', -1) AS UNSIGNED)
          WHEN r.personnel_action_type IS NULL AND TRIM(r.separation_cause) LIKE 'Step Increment (Step %→ Step %)'
            THEN CAST(SUBSTRING_INDEX(LOWER(r.separation_cause), '→ step ', -1) AS UNSIGNED)
          WHEN r.personnel_action_type IS NULL AND TRIM(r.separation_cause) = 'Promotion'
            THEN 1
          ELSE 1
        END AS step_val,
        r.service_record_id
      FROM service_record r
      WHERE r.official_employment_id = oe.official_employment_id
        AND r.voided_at IS NULL
        AND r.separation_cause IS NOT NULL
        AND (r.date_to IS NOT NULL
             OR TRIM(r.separation_cause) REGEXP '^[Ss][Tt][Ee][Pp][[:space:]]+[0-9]+$')
    ) v
    WHERE v.eff IS NOT NULL
      AND v.eff <= COALESCE(sr.date_from, CURDATE())
    ORDER BY v.eff DESC, v.service_record_id DESC
    LIMIT 1
  ),
  oe.step
) AS step`;

// JS twin of derivedStepSql: the step the given baseline record opens with,
// derived from recorded personnel actions; null when none is recorded (the
// caller falls back to official_employment.step). Rows: service_record rows
// of one employment. Baseline: the record whose step is being asked about
// (its date_from bounds the applicable actions; DATE columns arrive as
// "YYYY-MM-DD" strings — see config/db.js).
function deriveCurrentStep(recordRows, baselineDateFrom) {
  const actions = [];
  for (const r of recordRows) {
    // Cause text is normalized for DETECTION only: surrounding whitespace is
    // ignored by the anchors and runs of whitespace between "Step" and the
    // number by \s+; letter case is irrelevant ([Ss][Tt][Ee][Pp]). The
    // original text is never rewritten — database and history views display
    // exactly what was recorded.
    const actionType = r.personnel_action_type
      ? String(r.personnel_action_type).toUpperCase()
      : null;
    const cause = r.separation_cause;
    if (!cause && actionType !== 'PROMOTION') continue;
    const seedMatch = /^\s*[Ss][Tt][Ee][Pp]\s+(\d+)\s*$/.exec(cause || '');
    if (seedMatch) {
      if (actionType && !['STEP_INCREMENT', 'APPOINTMENT'].includes(actionType)) continue;
      // Seed-style: the action is effective at the record's own start date.
      // Works for open records too — the current period opened at that step.
      // (Record-row loaders alias the DATE column as date_from_iso; accept
      // the raw column as well so unit callers passing plain objects work.)
      const rawFrom = r.date_from_iso !== undefined && r.date_from_iso !== null
        ? r.date_from_iso
        : r.date_from;
      const eff = rawFrom ? String(rawFrom).slice(0, 10) : null;
      if (eff === null) continue;
      actions.push({ eff, step: Number(seedMatch[1]), id: r.service_record_id });
      continue;
    }
    // App-style actions take effect when the follow-up period begins, which
    // is only resolvable for a CLOSED record.
    if (r.date_to === null || r.date_to === undefined) continue;
    // dateStrings returns plain "YYYY-MM-DD"; add one day arithmetically
    // without Date round-trips (UTC pinning keeps leap months safe).
    const [year, month, day] = String(r.date_to).slice(0, 10).split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1, day));
    next.setUTCDate(next.getUTCDate() + 1);
    const effNext = next.toISOString().slice(0, 10);
    if (cause === 'Promotion' || actionType === 'PROMOTION') {
      actions.push({ eff: effNext, step: 1, id: r.service_record_id });
      continue;
    }
    const incMatch = /^Step Increment \(Step \d+ → Step (\d+)\)$/i.exec(cause || '');
    if (incMatch && (!actionType || actionType === 'STEP_INCREMENT')) {
      actions.push({ eff: effNext, step: Number(incMatch[1]), id: r.service_record_id });
    }
  }
  // Latest action effective on or before the baseline's start date; an
  // absent baseline date (legacy record) allows any recorded action.
  const applicable = actions.filter(
    (a) => baselineDateFrom === null || a.eff <= baselineDateFrom
  );
  if (!applicable.length) return null;
  applicable.sort((a, b) =>
    a.eff === b.eff ? b.id - a.id : a.eff < b.eff ? -1 : 1
  );
  return applicable[applicable.length - 1].step;
}

// The single maiden name is derived from the three structured parts. It is not
// stored twice: there is no personnel.maiden_name column any more.
const MAIDEN_FULL_NAME_SQL = `CONCAT_WS(' ', NULLIF(p.maiden_first_name, ''), NULLIF(p.maiden_middle_name, ''), NULLIF(p.maiden_last_name, '')) AS maiden_name`;

// JS twin of MAIDEN_FULL_NAME_SQL, for rows already fetched (audit compare).
function maidenNameOf(row) {
  return [row.maiden_first_name, row.maiden_middle_name, row.maiden_last_name]
    .filter((part) => part && String(part).trim())
    .join(' ') || null;
}

// Shared SELECT that joins a personnel row with employment, plantilla,
// latest service record, eligibility, and contact details.
const employeeQuery = `
  SELECT p.personnel_id AS employee_id,
    p.first_name, p.middle_name, p.last_name, p.suffix_name, p.sex, p.date_of_birth,
    p.birthplace, p.maiden_last_name, p.maiden_first_name, p.maiden_middle_name,
    p.civil_status AS civil_status_code, p.citizenship AS citizenship_code,
    p.tin_number AS tin, p.employment_type,
    p.archived_at, p.trashed_at, p.deleted_at,
    CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
    ${MAIDEN_FULL_NAME_SQL},
    oe.official_employment_id,
    ${derivedStepSql},
    pl.plantilla_id, pl.item_number, pl.plantilla_year, pl.salary_grade,
    pos.position_id, pos.position_code, pos.position_title,
    ou.operating_unit_id, ou.operating_unit_name,
    orgu.unit_code AS organizational_unit_code,
    orgu.unit_name AS organizational_unit_name,
    pa.place_assignment_id AS place_id, pa.place_name,
    COALESCE(
      (
        SELECT DATE_FORMAT(sr_oa.date_from, '%Y-%m-%d')
        FROM service_record sr_oa
        WHERE sr_oa.official_employment_id = oe.official_employment_id
          AND sr_oa.is_original_appointment = 1
          AND sr_oa.voided_at IS NULL
        LIMIT 1
      ),
      (
        SELECT DATE_FORMAT(MIN(sr_orig.date_from), '%Y-%m-%d')
        FROM service_record sr_orig
        WHERE sr_orig.official_employment_id = oe.official_employment_id
          AND sr_orig.voided_at IS NULL
      )
    ) AS origin_appointment,
    (
  SELECT DATE_FORMAT(MAX(sr_hist.date_to), '%Y-%m-%d')
  FROM service_record sr_hist
  WHERE sr_hist.official_employment_id = oe.official_employment_id
    AND sr_hist.voided_at IS NULL
) AS last_promotion,
(
  SELECT sr_hist.designation
  FROM service_record sr_hist
  WHERE sr_hist.official_employment_id = oe.official_employment_id
    AND sr_hist.voided_at IS NULL
    AND sr_hist.date_to = (
      SELECT MAX(date_to) FROM service_record
      WHERE official_employment_id = oe.official_employment_id AND voided_at IS NULL
    )
  LIMIT 1
) AS last_promotion_designation,
    es.employment_status_id, es.status_name AS employment_status_name,
    sr.service_record_id,
     sr.designation, sr.salary, sr.separation_date, sr.separation_cause,
    ac.area_code_number AS area_code, ac.area_name,
    atc.area_initial AS area_type_code, atc.area_type_name,
    plv.position_level_initial AS position_level_code, plv.position_level_name,
    ppa.attribute_value AS p_pa_attribute,
    el.eligibility_name AS eligibility,
    ci.email_address, ci.mobile_number, ci.address AS residential_address,
    (
      SELECT JSON_OBJECT(
        'suspension_id', s.suspension_id,
        'start_date', DATE_FORMAT(s.suspension_start, '%Y-%m-%d'),
        'end_date', DATE_FORMAT(s.suspension_end, '%Y-%m-%d'),
        'remarks', s.remarks
      )
      FROM personnel_suspension s
      WHERE s.personnel_id = p.personnel_id AND s.removed_at IS NULL
      ORDER BY s.suspension_start DESC, s.suspension_id DESC
      LIMIT 1
    ) AS suspension
  FROM personnel p
  LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
  LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
  LEFT JOIN positions pos ON pos.position_id = pl.position_id
  LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
  LEFT JOIN organizational_units orgu ON orgu.id = pl.organizational_unit_id
  ${currentServiceRecordJoin}
  LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
  LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
  LEFT JOIN area_code ac ON ac.area_id = pl.area_id
  LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
  LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
  LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
  LEFT JOIN personnel_eligibility pe ON pe.personnel_id = p.personnel_id
  LEFT JOIN eligibility el ON el.eligibility_id = pe.eligibility_id
  LEFT JOIN contact_information ci ON ci.personnel_id = p.personnel_id`;

// Office code prefix for plantilla item numbers (OSEC-DOTrB-{code}-{seq}-{year}).
// The DB stores position_code, item_number, and plantilla_year separately;
// DOTrB is the constant office code — same convention as the hardcoded
// 'OSEC-DOTrB' office_code in the dropdown queries below.
const PLANTILLA_OFFICE_CODE = 'OSEC-DOTrB';

function plantillaNumber(row) {
  return row.plantilla_id ? `${PLANTILLA_OFFICE_CODE}-${row.position_code}-${row.item_number}-${row.plantilla_year}` : '—';
}

// Free-text search for the Employees list (`?q=`).
//
// The page used to filter only the rows it had already downloaded, so anyone
// beyond the loaded page was unreachable by search. The predicate covers the
// same fields the client matched — the full name, the "Last, First Middle"
// form and the plantilla item number — but runs in SQL over the whole table,
// and the caller applies it to the COUNT query too so `total` describes the
// matches, not the population.
//
// Returns { clause: '', params: [] } when there is no term, so callers can
// splice it into any WHERE without branching.
function employeeSearchClause(rawQuery) {
  const term = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!term) return { clause: '', params: [] };

  // LIKE wildcards typed by the user are treated literally; the escaped
  // term is also length-capped so a pathological query cannot hurt the scan.
  const escaped = term.slice(0, 100).replace(/[\\%_]/g, (match) => `\\${match}`);
  const like = `%${escaped}%`;

  const fullName = "CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, ''))";
  const listedName = "CONCAT_WS(', ', p.last_name, CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), NULLIF(p.suffix_name, '')))";
  const itemNumber = `CONCAT_WS('-', '${PLANTILLA_OFFICE_CODE}', pos.position_code, pl.item_number, pl.plantilla_year)`;

  return {
    clause: `AND (${fullName} LIKE ? OR ${listedName} LIKE ? OR ${itemNumber} LIKE ?)`,
    params: [like, like, like],
  };
}

// ----------------------------------------------------------------
// The Filters panel also runs server-side.
//
// The page used to filter the downloaded rows, which is the same bug the
// search had: with a paginated list a filter selected "Permanent" only over
// the first page, so the header showed the whole population and the table
// showed a slice of it. Each facet is translated to SQL below, combined with
// AND across facets and OR within one (multi-select), and applied to the page
// query *and* its COUNT so `total`/"Load more" describe the filtered set.
// ----------------------------------------------------------------

// TRUE when the employee is currently suspended. Mirrors the client's
// hasCurrentSuspension(): a suspension-ish current status, or a recorded
// suspension whose range covers today.
const SUSPENSION_FLAG_SQL = `(
    es.status_name LIKE '%suspend%'
    OR EXISTS (
      SELECT 1 FROM personnel_suspension s
      WHERE s.personnel_id = p.personnel_id
        AND s.removed_at IS NULL
        AND s.suspension_start <= CURDATE()
        AND (s.suspension_end IS NULL OR s.suspension_end >= CURDATE())
    )
  )`;

const SUSPENSION_WRITE_BLOCKED_ERROR =
  'Service records cannot be added while this employee is under suspension. Update the suspension record first.';

// Restrict appointment and promotion writes using persisted suspension
// lifecycle records. Historical service-record entry remains available.
// Deliberately not used by the suspension sync — that module owns the mirror
// rows and must keep writing them for an active suspension.
async function rejectSuspendedWrite(res, personnelId, connection = pool) {
  return rejectActiveSuspension(
    res,
    personnelId,
    connection,
    SUSPENSION_WRITE_BLOCKED_ERROR
  );
}

// "Date Added" is the employee's origin appointment: the flagged original
// appointment if present, else the earliest non-voided service record — the
// same expression employeeQuery selects as origin_appointment.
const ORIGIN_APPOINTMENT_SQL = `COALESCE(
    (
      SELECT sr_oa.date_from FROM service_record sr_oa
      WHERE sr_oa.official_employment_id = oe.official_employment_id
        AND sr_oa.is_original_appointment = 1
        AND sr_oa.voided_at IS NULL
      LIMIT 1
    ),
    (
      SELECT MIN(sr_orig.date_from) FROM service_record sr_orig
      WHERE sr_orig.official_employment_id = oe.official_employment_id
        AND sr_orig.voided_at IS NULL
    )
  )`;

// Calendar buckets, Monday-start weeks to match the client's inTimeBucket().
const DATE_ADDED_BUCKET_SQL = {
  this_week: `YEARWEEK(${ORIGIN_APPOINTMENT_SQL}, 3) = YEARWEEK(CURDATE(), 3)`,
  last_week: `YEARWEEK(${ORIGIN_APPOINTMENT_SQL}, 3) = YEARWEEK(CURDATE() - INTERVAL 1 WEEK, 3)`,
  this_month: `DATE_FORMAT(${ORIGIN_APPOINTMENT_SQL}, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')`,
  last_month: `DATE_FORMAT(${ORIGIN_APPOINTMENT_SQL}, '%Y-%m') = DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m')`,
  this_year: `YEAR(${ORIGIN_APPOINTMENT_SQL}) = YEAR(CURDATE())`,
  last_year: `YEAR(${ORIGIN_APPOINTMENT_SQL}) = YEAR(CURDATE()) - 1`,
};

// Reads a repeated/comma-joined query parameter into a clean list. Values are
// only ever used as bound parameters (never interpolated), and are capped so
// a hand-crafted URL cannot build a huge IN (...) list.
function readListParam(value, { max = 40, maxLength = 120 } = {}) {
  const groups = Array.isArray(value) ? value : [value];
  const values = [];

  for (const group of groups) {
    if (typeof group !== 'string') continue;
    for (const part of group.split(',')) {
      const item = part.trim();
      if (!item || item.length > maxLength || values.includes(item)) continue;
      values.push(item);
      if (values.length >= max) break;
    }
  }

  return values;
}

// Shared with recordStateController: the Archive lists read their filter
// facets the same way, so the parsing rules (trim, dedupe, cap) never drift.
exports.readListParam = readListParam;

function employeeFilterClause(rawQuery) {
  const query = rawQuery || {};
  const clauses = [];
  const params = [];

  const inList = (column, values) => {
    if (!values.length) return;
    clauses.push(`${column} IN (${values.map(() => '?').join(', ')})`);
    params.push(...values);
  };

  inList('ou.operating_unit_name', readListParam(query.operatingUnit));
  inList('es.status_name', readListParam(query.status));
  inList('pa.place_name', readListParam(query.placeOfAssignment));
  inList('p.sex', readListParam(query.sex, { max: 10, maxLength: 40 }));
  inList('p.civil_status', readListParam(query.civilStatus, { max: 20, maxLength: 40 }));

  // Suspension and service record are two-state toggles: picking both states
  // is the same as picking neither, so no predicate is emitted.
  const suspension = readListParam(query.suspension).filter(
    (value) => value === 'suspended' || value === 'not_suspended'
  );
  if (suspension.length === 1) {
    const flag = suspension[0] === 'suspended' ? 1 : 0;
    clauses.push(`COALESCE(${SUSPENSION_FLAG_SQL}, 0) = ${flag}`);
  }

  const serviceRecord = readListParam(query.serviceRecord).filter(
    (value) => value === 'with_service_record' || value === 'no_service_record'
  );
  if (serviceRecord.length === 1) {
    clauses.push(
      `sr.service_record_id IS ${serviceRecord[0] === 'with_service_record' ? 'NOT NULL' : 'NULL'}`
    );
  }

  // "newest"/"oldest" are ordering values, not time buckets — they belong to
  // the sort clause below, so they are ignored here.
  const buckets = readListParam(query.dateAdded).filter(
    (value) => DATE_ADDED_BUCKET_SQL[value]
  );
  if (buckets.length) {
    clauses.push(
      `(${buckets.map((bucket) => `(${DATE_ADDED_BUCKET_SQL[bucket]})`).join(' OR ')})`
    );
  }

  // Tag filter: a comma-joined list of tag ids; a record must have ALL of them.
  const tagIds = Array.from(
    new Set(
      readListParam(query.tags, { max: 50, maxLength: 12 })
        .map((value) => Number(value))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    )
  );
  if (tagIds.length) {
    clauses.push(
      `p.personnel_id IN (
         SELECT pt.personnel_id FROM personnel_tags pt
         WHERE pt.tag_id IN (${tagIds.map(() => '?').join(', ')})
         GROUP BY pt.personnel_id
         HAVING COUNT(DISTINCT pt.tag_id) = ?
       )`
    );
    params.push(...tagIds, tagIds.length);
  }

  return {
    clause: clauses.length ? `AND ${clauses.join('\n           AND ')}` : '',
    params,
  };
}

// ----------------------------------------------------------------
// ORDER BY for the Employees list (`?sort=<key>&dir=asc|desc`).
//
// Sorting had the same pagination problem as search and filters: ordering the
// loaded rows only reorders one page. The key is looked up in this whitelist
// (never used as SQL text), every expression resolves to a column the page
// query already selects or joins, and each option ends with personnel_id so
// consecutive pages cannot overlap when the sorted column has ties.
// ----------------------------------------------------------------
const EMPLOYEE_SORT_COLUMNS = {
  first_name: ['p.first_name'],
  last_name: ['p.last_name'],
  // The column renders "OSEC-DOTrB-{position_code}-{item_number}-{year}", so
  // order by those parts in order, with the item number compared numerically
  // (text form as tiebreak). That is the order the old numeric collation over
  // the rendered string produced, so rows stay where users expect them.
  plantilla_item_no: [
    'pos.position_code',
    'CAST(pl.item_number AS UNSIGNED)',
    'pl.item_number',
    'pl.plantilla_year',
  ],
  position_title: ['pos.position_title'],
  operating_unit_name: ['ou.operating_unit_name'],
  place_name: ['pa.place_name'],
  sex: ['p.sex'],
  employment_status_name: ['es.status_name'],
  // "Date Added" ordering from the Filters panel (newest record first / first
  // on record first) — the sort that used to run in the browser.
  newest: ['p.personnel_id'],
  oldest: ['p.personnel_id'],
};

const EMPLOYEE_DEFAULT_ORDER = 'ORDER BY p.last_name, p.first_name, p.personnel_id';

function employeeSortClause(rawQuery) {
  const query = rawQuery || {};
  const key = typeof query.sort === 'string' ? query.sort.trim().toLowerCase() : '';
  const columns = EMPLOYEE_SORT_COLUMNS[key];
  if (!columns) return EMPLOYEE_DEFAULT_ORDER;

  const requested = String(query.dir || '').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  // The two Date Added entries are a fixed pair of orderings, not directions.
  const direction = key === 'newest' ? 'DESC' : key === 'oldest' ? 'ASC' : requested;

  const ordered = columns.map((column) => `${column} ${direction}`).join(', ');
  return `ORDER BY ${ordered}, p.last_name, p.first_name, p.personnel_id`;
}

// Joins the filter facets need. The page query already joins all of them; the
// COUNT query is built on its own, so it must add the same tables or a filter
// on operating unit / place / status / service record would error there.
const employeeFilterJoins = `
    LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
    LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
    ${currentServiceRecordJoin}
    LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id`;

// The employeeQuery JSON_OBJECT subquery returns the latest suspension as a
// JSON object (mysql2 may deliver it pre-parsed or as a JSON string depending
// on driver settings). Normalizes it into the array shape the frontend
// expects ([] when the employee has no suspension on record).
function normalizeSuspensionField(value) {
  if (!value) return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed ? [parsed] : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [value];
}

// =========================================================================
// EMPLOYEE LISTS
//
// Classification separation: a person appears in the Official list ONLY if
// they hold an official_employment row, and in the Contract list ONLY if
// they hold a contract_employment row. The employment_type column is kept
// in sync by the creation/update flows and the DB triggers, but the lists
// are driven by the relationships themselves so a drifted column can never
// put someone on the wrong page (or on both).
// =========================================================================

exports.selectPromotionBaseline = selectPromotionBaseline;
exports.deriveCurrentStep = deriveCurrentStep;
exports.reconcileOfficialEmploymentFromServiceRecords = reconcileOfficialEmploymentFromServiceRecords;

// Population-wide aggregates for the Employees page stat chips (Male, Female,
// Permanent, …). They are computed over the whole official population in the
// database, not over the page of rows the browser happens to hold: the list is
// paginated, so counting rendered rows under-reports every chip as soon as
// there are more than `limit` employees. Scope and status source match
// getAllEmployees exactly (official_employment row + current service record).
const employeeSexStatsQuery = `
  SELECT COALESCE(NULLIF(p.sex, ''), 'Unspecified') AS sex, COUNT(*) AS count
  FROM personnel p
  JOIN official_employment oe ON oe.personnel_id = p.personnel_id
  WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
  GROUP BY COALESCE(NULLIF(p.sex, ''), 'Unspecified')
`;

function employmentStatusStatsQuery() {
  return `
    SELECT es.status_name AS status_name, COUNT(*) AS count
    FROM personnel p
    JOIN official_employment oe ON oe.personnel_id = p.personnel_id
    ${currentServiceRecordJoin}
    LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
    WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
    GROUP BY es.status_name
  `;
}

// Turns the two GROUP BY result sets into the keyed maps the page reads:
// { bySex: { Male, Female, … }, byStatus: { 'Permanent': n, … }, total: N }.
// `total` is the population-wide count (sum of the sex rows, which cover every
// official employee regardless of status), so the page header can show the
// whole population even while `total` (pagination) reflects a filtered search.
function toEmployeeStats(sexRows = [], statusRows = []) {
  const bySex = {};
  for (const row of sexRows) {
    bySex[row.sex] = Number(row.count) || 0;
  }

  const byStatus = {};
  for (const row of statusRows) {
    if (!row.status_name) continue;
    byStatus[row.status_name] = Number(row.count) || 0;
  }

  const total = sexRows.reduce((sum, row) => sum + (Number(row.count) || 0), 0);

  return { bySex, byStatus, total };
}

exports.getAllEmployees = async (req, res) => {
  try {
    // The Employees page shows OFFICIAL personnel exclusively — contract
    // workers have their own page and must never appear here.
    const { limit, offset } = parsePagination(req.query);
    // Server-side search: `q` narrows both the page and its total, so a name
    // that falls beyond the loaded rows is still findable.
    const search = employeeSearchClause(req.query && req.query.q);
    // Filters panel facets (operating unit, status, place of assignment, sex,
    // suspension, service record, date added) — also applied to the total.
    const filters = employeeFilterClause(req.query);
    // Sorting is server-side too, for the same pagination reason.
    const sortClause = employeeSortClause(req.query);
    const [
      [rows],
      [[{ total }]],
      [sexRows],
      [statusRows],
    ] = await Promise.all([
      pool.query(
        `${employeeQuery}
         WHERE oe.official_employment_id IS NOT NULL
           AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
           ${search.clause}
           ${filters.clause}
         ${sortClause}
         LIMIT ? OFFSET ?`,
        [...search.params, ...filters.params, limit, offset]
      ),
      // Total count for pagination display and the page header. The same
      // search and filter predicates (and the joins they need) apply here so
      // "Load more" knows how many matches remain.
      pool.query(
        `SELECT COUNT(*) as total FROM personnel p
         JOIN official_employment oe ON oe.personnel_id = p.personnel_id
         LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
         LEFT JOIN positions pos ON pos.position_id = pl.position_id
         ${employeeFilterJoins}
         WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
           ${search.clause}
           ${filters.clause}`,
        [...search.params, ...filters.params]
      ),
      pool.query(employeeSexStatsQuery),
      pool.query(employmentStatusStatsQuery()),
    ]);

    await attachTags(rows, req);
    const stats = toEmployeeStats(sexRows, statusRows);

    log.info('list_employees', {
      count: rows.length,
      total,
      scope: 'official-page',
      limit,
      offset,
      searched: Boolean(search.clause),
      filtered: Boolean(filters.clause),
      sorted: sortClause !== EMPLOYEE_DEFAULT_ORDER,
    });
    res.json({
      total,
      limit,
      offset,
      stats,
      data: rows.map((row) => ({
        ...row,
        suspension: normalizeSuspensionField(row.suspension),
        plantilla_item_no: plantillaNumber(row),
      }))
    });
  } catch (err) {
    log.error('list_employees_failed', { scope: 'official-page', error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// Contract-of-service list SELECT: personnel + contact info joined with the
// contract tables. Dates and per-period type come from the LATEST
// contract_service_record row (the current contract period); the parent
// contract_information row only anchors contract_information_id / position.
const contractQuery = `
  SELECT p.personnel_id AS employee_id,
    p.first_name, p.middle_name, p.last_name, p.suffix_name,
    CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
    p.sex, p.date_of_birth, p.birthplace, p.civil_status, p.citizenship,
    p.maiden_last_name, p.maiden_first_name, p.maiden_middle_name,
    ${MAIDEN_FULL_NAME_SQL},
    p.tin_number AS tin_id, p.deleted_at, p.archived_at, p.trashed_at,
    ci.email_address AS email, ci.mobile_number AS contact_number,
    ci.address AS residential_address,
    cet.type_name AS employment_status_name,
    cinf.contract_information_id,
    cur.date_from AS engagement_date,
    cur.date_to AS separation_date,
    cur.separation_cause AS separation_cause,
    cinf.position AS position,
    (
      SELECT el.eligibility_name
      FROM personnel_eligibility pe
      JOIN eligibility el ON el.eligibility_id = pe.eligibility_id
      WHERE pe.personnel_id = p.personnel_id
      ORDER BY el.eligibility_name
      LIMIT 1
    ) AS eligibility
  FROM personnel p
  LEFT JOIN contact_information ci ON ci.personnel_id = p.personnel_id
  LEFT JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
  LEFT JOIN contract_information cinf ON cinf.contract_information_id = ce.contract_information_id
  ${LATEST_CSR_JOIN}
  LEFT JOIN contract_employment_types cet
    ON cet.contract_employment_type_id = COALESCE(cur.contract_employment_type_id, ce.contract_employment_type_id)`;

// Reused by recordStateController for the Archive/Trash contract lists.
exports.contractQuery = contractQuery;

// Reused by recordStateController so its Archive lists agree with the
// profile page on which service record holds the employee's CURRENT
// appointment details.
exports.currentServiceRecordJoin = currentServiceRecordJoin;

exports.getAllContractEmployees = async (req, res) => {
  try {
    // Relationship-driven: must hold a contract_employment row.
    const { limit, offset } = parsePagination(req.query);
    const [rows] = await pool.query(
      `${contractQuery}
       WHERE ce.contract_employment_id IS NOT NULL
         AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
       ORDER BY p.last_name, p.first_name
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    // Get total count for pagination display
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) as total FROM personnel p
       JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
       WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL`
    );

    await attachTags(rows, req);
    log.info('list_contract_employees', { count: rows.length, total, scope: 'contract', limit, offset });
    res.json({
      total,
      limit,
      offset,
      data: rows
    });
  } catch (err) {
    log.error('list_contract_employees_failed', { scope: 'contract', error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// CONTRACT OF SERVICE — GET SINGLE (profile page)
// =========================================================================

exports.getContractEmployeeById = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `${contractQuery} WHERE p.personnel_id = ? AND p.employment_type = 'Contract'`,
      [req.params.id]
    );
    if (!rows.length) {
      log.warn('get_contract_employee_not_found', { employeeId: req.params.id });
      return res.status(404).json({ error: 'Contract employee not found' });
    }
    await attachTags(rows, req);
    log.info('get_contract_employee', { employeeId: req.params.id });
    res.json(rows[0]);
  } catch (err) {
    log.error('get_contract_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// CONTRACT OF SERVICE — UPDATE (profile page Save)
// PARTIAL update: only the keys present in the body are written. The profile
// edits one field at a time, so it sends exactly that field — the stored
// values of every other column are never rewritten (or re-validated) by an
// unrelated edit. A caller that still posts the whole record keeps working,
// because every provided key is applied.
// =========================================================================

// Personnel columns the contract profile may change. `tin_id` is the API's
// name for the canonical `personnel.tin_number` column.
const CONTRACT_PERSONNEL_FIELDS = [
  { key: 'first_name', column: 'first_name', normalize: (v) => v || null },
  { key: 'middle_name', column: 'middle_name', normalize: (v) => v || null },
  { key: 'last_name', column: 'last_name', normalize: (v) => v || null },
  { key: 'suffix_name', column: 'suffix_name', normalize: (v) => v || null },
  { key: 'sex', column: 'sex', normalize: (v) => v || null },
  { key: 'date_of_birth', column: 'date_of_birth', normalize: nullableDate },
  { key: 'civil_status', column: 'civil_status', normalize: (v) => v || null },
  { key: 'maiden_first_name', column: 'maiden_first_name', normalize: (v) => v || null },
  { key: 'maiden_middle_name', column: 'maiden_middle_name', normalize: (v) => v || null },
  { key: 'maiden_last_name', column: 'maiden_last_name', normalize: (v) => v || null },
  { key: 'birthplace', column: 'birthplace', normalize: (v) => v || null },
  { key: 'citizenship', column: 'citizenship', normalize: (v) => v || null },
  { key: 'tin_id', column: 'tin_number', normalize: (v) => normalizeTin(v) || null },
];

// Contract period leaves — they live on the LATEST contract_service_record
// row (the current contract), never on the parent contract_information.
const CONTRACT_PERIOD_FIELDS = [
  { key: 'engagement_date', column: 'date_from', normalize: nullableDate },
  { key: 'separation_date', column: 'date_to', normalize: nullableDate },
  { key: 'separation_cause', column: 'separation_cause', normalize: (v) => v || null },
];

// Contract leaves that stay on contract_information (position title).
const CONTRACT_HISTORY_FIELDS = [
  { key: 'position', column: 'position', normalize: (v) => v || null },
];

// Fetches (and locks) the bridge row + the LATEST contract_service_record for
// a personnel id. Self-heals a missing service record by seeding it from the
// parent contract_information (only possible for pre-migration rows), so a
// partial migration can never make the current period uneditable.
async function lockCurrentContract(connection, personnelId) {
  const [[bridge]] = await connection.query(
    `SELECT ce.contract_employment_id, ce.contract_information_id,
            ce.contract_employment_type_id,
            cet.type_name AS contract_type
     FROM contract_employment ce
     LEFT JOIN contract_employment_types cet
       ON cet.contract_employment_type_id = ce.contract_employment_type_id
     WHERE ce.personnel_id = ?
     FOR UPDATE`,
    [personnelId]
  );
  if (!bridge) return { bridge: null, current: null };

  const selectLatest = () =>
    connection.query(
      `SELECT csr.*, cet.type_name AS type_name
       FROM contract_service_record csr
       LEFT JOIN contract_employment_types cet
         ON cet.contract_employment_type_id = csr.contract_employment_type_id
       WHERE csr.contract_employment_id = ?
       ORDER BY csr.contract_service_record_id DESC
       LIMIT 1
       FOR UPDATE`,
      [bridge.contract_employment_id]
    );

  let [rows] = await selectLatest();
  if (!rows.length) {
    await connection.query(
      `INSERT INTO contract_service_record
         (contract_employment_id, date_from, date_to, separation_cause, contract_employment_type_id)
       SELECT ce.contract_employment_id, cinf.date_hired, cinf.date_of_separation,
               COALESCE(NULLIF(TRIM(cinf.separation_cause), ''), 'Original Contract') AS separation_cause,
               ce.contract_employment_type_id
       FROM contract_employment ce
       JOIN contract_information cinf ON cinf.contract_information_id = ce.contract_information_id
       WHERE ce.contract_employment_id = ?`,
      [bridge.contract_employment_id]
    );
    [rows] = await selectLatest();
  }

  return { bridge, current: rows[0] || null };
}

function hasBodyField(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

exports.updateContractEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    const b = req.body || {};
    await connection.beginTransaction();

    const [beforeRows] = await connection.query(
      'SELECT first_name, middle_name, last_name, suffix_name FROM personnel WHERE personnel_id = ? AND employment_type = \'Contract\'',
      [req.params.id]
    );
    if (!beforeRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Contract employee not found' });
    }

    // 0) Duplicate-TIN guard — only when this request actually changes the TIN
    //    (the record's own row is excluded). Mirrors updateEmployee so the
    //    user gets a field-level message instead of a raw unique-index 500.
    if (hasBodyField(b, 'tin_id')) {
      const duplicateTin = await findDuplicateTin(connection, b.tin_id, req.params.id);
      if (duplicateTin) {
        const message = duplicateTinError(duplicateTin);
        await connection.rollback();
        log.warn('update_contract_duplicate_tin', { employeeId: req.params.id });
        return res.status(409).json({ error: message, fields: { tin_id: message } });
      }
    }

    // 1) Personnel basics — only the columns this request actually carries.
    const personnelFields = CONTRACT_PERSONNEL_FIELDS.filter((field) =>
      hasBodyField(b, field.key)
    );
    if (personnelFields.length) {
      await connection.query(
        `UPDATE personnel SET ${personnelFields.map((field) => `${field.column} = ?`).join(', ')}
         WHERE personnel_id = ?`,
        [...personnelFields.map((field) => field.normalize(b[field.key])), req.params.id]
      );
    }

    // 2) Contact info (1:1 row). Updated when it exists, created when the
    //    record was created before contact details were captured — otherwise
    //    the edit would silently disappear.
    const contactFields = [
      { key: 'email', column: 'email_address' },
      { key: 'contact_number', column: 'mobile_number' },
      { key: 'residential_address', column: 'address' },
    ].filter((field) => hasBodyField(b, field.key));

    if (contactFields.length) {
      const [contactRows] = await connection.query(
        'SELECT personnel_id FROM contact_information WHERE personnel_id = ?',
        [req.params.id]
      );
      if (contactRows.length) {
        await connection.query(
          `UPDATE contact_information SET ${contactFields.map((field) => `${field.column} = ?`).join(', ')}
           WHERE personnel_id = ?`,
          [...contactFields.map((field) => b[field.key] || null), req.params.id]
        );
      } else {
        await connection.query(
          `INSERT INTO contact_information (personnel_id, ${contactFields.map((field) => field.column).join(', ')})
           VALUES (?, ${contactFields.map(() => '?').join(', ')})`,
          [req.params.id, ...contactFields.map((field) => b[field.key] || null)]
        );
      }
    }

    // 3) Contract period edits go to the LATEST contract_service_record row;
    //    position stays on the parent contract_information; type stays on the
    //    bridge (the current-type pointer).
    const periodFields = CONTRACT_PERIOD_FIELDS.filter((field) =>
      hasBodyField(b, field.key)
    );
    const historyFields = CONTRACT_HISTORY_FIELDS.filter((field) =>
      hasBodyField(b, field.key)
    );
    const typeProvided = hasBodyField(b, 'employment_status_name');

    if (periodFields.length || historyFields.length || typeProvided) {
      const { bridge, current } = await lockCurrentContract(connection, req.params.id);
      if (!bridge) {
        await connection.rollback();
        return res.status(400).json({ error: 'This contract record has no contract details to update.' });
      }

      // A partial update may carry only one side of the period, so compare the
      // effective dates (edited value, else the stored one) instead of the
      // request body alone. An inverted period would corrupt the current
      // contract and the renewal/separation reads downstream.
      if (
        current &&
        (hasBodyField(b, 'engagement_date') || hasBodyField(b, 'separation_date'))
      ) {
        const effectiveFrom = hasBodyField(b, 'engagement_date')
          ? nullableDate(b.engagement_date)
          : current.date_from;
        const effectiveTo = hasBodyField(b, 'separation_date')
          ? nullableDate(b.separation_date)
          : current.date_to;
        if (effectiveFrom && effectiveTo && String(effectiveTo) < String(effectiveFrom)) {
          await connection.rollback();
          const message = 'Date of separation cannot be earlier than the contract start date.';
          const field = hasBodyField(b, 'separation_date') ? 'separation_date' : 'engagement_date';
          return res.status(400).json({ error: message, fields: { [field]: message } });
        }
      }

      if (periodFields.length) {
        await connection.query(
          `UPDATE contract_service_record SET ${periodFields.map((field) => `${field.column} = ?`).join(', ')}
           WHERE contract_service_record_id = ?`,
          [...periodFields.map((field) => field.normalize(b[field.key])), current.contract_service_record_id]
        );
      }

      if (historyFields.length) {
        await connection.query(
          `UPDATE contract_information SET ${historyFields.map((field) => `${field.column} = ?`).join(', ')}
           WHERE contract_information_id = ?`,
          [...historyFields.map((field) => field.normalize(b[field.key])), bridge.contract_information_id]
        );
      }

      if (typeProvided) {
        // An explicitly cleared/unknown status must fail loudly instead of
        // reporting success while the stored type silently stays the same.
        const statusName = b.employment_status_name ? String(b.employment_status_name).trim() : '';
        const [[typeRow]] = await connection.query(
          'SELECT contract_employment_type_id FROM contract_employment_types WHERE type_name = ?',
          [statusName]
        );
        if (!typeRow) {
          await connection.rollback();
          return res.status(400).json({ error: 'Please choose a valid employment status.' });
        }
        await connection.query(
          'UPDATE contract_employment SET contract_employment_type_id = ? WHERE personnel_id = ?',
          [typeRow.contract_employment_type_id, req.params.id]
        );
      }
    }

    // 4) Eligibility (same shared helper the official profile uses). Only
    //    touched when the request carries it, so unrelated edits leave it be.
    if (hasBodyField(b, 'eligibility')) {
      await setEligibility(connection, req.params.id, b.eligibility);
    }

    await connection.commit();
    publish('employee.updated', { id: req.params.id });
    log.info('update_contract_employee_ok', { employeeId: req.params.id });
    res.json({ message: 'Contract employee updated successfully' });

    const before = beforeRows[0];
    const employeeName = [before.first_name, before.middle_name, before.last_name, before.suffix_name].filter(Boolean).join(' ');
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName,
      action: 'updated contract of service record',
      category: MODULES.contract,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback();
    log.error('update_contract_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not save this contract record. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// CONTRACT OF SERVICE — RENEW / DO NOT RENEW (Manage Contract)
//
// One endpoint for both decisions so the profile's Manage Contract modal never
// has to stitch two writes together:
//
//   renew        → the current (latest) contract_service_record is closed —
//                  the first row stays Original Contract, later rows become
//                  Renewed — and a NEW contract_service_record row is
//                  inserted for the renewed term (+ optional Job Order /
//                  Contract of Service type). The parent contract_information
//                  row is never rewritten.
//   do_not_renew → separation reason + the current Philippine date as the
//                  effective separation date (stamped server-side, any client
//                  date is ignored), recorded on the current
//                  contract_service_record row — no new period is created. The
//                  record is archived immediately with the same guarded soft
//                  state change POST /employees/:id/archive performs, so the
//                  manual decision never waits for the contract end date or
//                  the 3-day grace period. That UPDATE is idempotent, so
//                  repeated requests cannot create a duplicate archive record.
//
// Both decisions append one audit_log row (category "Contract of Service"),
// which is what the History Logs page reads; the profile's Contract History
// tab reads contract_service_record itself.
// =========================================================================

const CONTRACT_DECISIONS = ['renew', 'do_not_renew'];

// The reasons the HRIS already records for a contract separation (the contract
// seed uses these; the automatic expiry handler writes "Did Not Renew").
const CONTRACT_SEPARATION_REASONS = [
  'Did Not Renew',
  'End of Contract',
  'Non-renewal',
  'Resignation',
  'Transfer to Other Agency',
];

const CONTRACT_TYPE_NAMES = ['Job Order', 'Contract of Service'];
const CONTRACT_REASON_MAX = 255;

// "YYYY-MM-DD" → the same string when it is a real calendar date, else null.
function isoDateOrNull(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;

  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return text;
}

const contractDateText = (value) =>
  value ? String(value).slice(0, 10) : 'not set';

// Prefer the signed-in user over a client-supplied header, like the archive and
// restore endpoints: the history entry must name an accountable actor.
function contractActorOf(req) {
  if (req.user) {
    const sessionName =
      req.user.name ||
      [req.user.first_name, req.user.last_name].filter(Boolean).join(' ') ||
      req.user.email;
    if (sessionName) return String(sessionName).slice(0, 150);
  }
  return resolveAuditActor(req.user);
}

// One history entry per decision, written inside the decision's transaction so
// the profile can reload Contract History immediately and see it.
async function recordContractHistory(connection, personnelId, actor, oldValue, newValue, action) {
  await connection.query(
    `INSERT INTO audit_log (personnel_id, category, old_value, new_value, action, performed_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      personnelId,
      MODULES.contract,
      oldValue ? String(oldValue).slice(0, 255) : null,
      newValue ? String(newValue).slice(0, 255) : null,
      action,
      actor,
    ]
  );
}

exports.updateContractDecision = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;

    const b = req.body || {};
    const decision = String(b.action || '').trim();
    if (!CONTRACT_DECISIONS.includes(decision)) {
      return res.status(400).json({ error: 'Choose whether the contract is renewed or not renewed.' });
    }

    await connection.beginTransaction();

    // The contract rows are locked for the whole decision so two requests can
    // never interleave and record a renewal twice. The current contract period
    // is the LATEST contract_service_record row.
    const [[person]] = await connection.query(
      `SELECT CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name
       FROM personnel p
       WHERE p.personnel_id = ? AND p.employment_type = 'Contract'`,
      [req.params.id]
    );

    const { bridge, current } = await lockCurrentContract(connection, req.params.id);
    if (!person || !bridge || !current) {
      await connection.rollback();
      return res.status(404).json({ error: 'Contract employee not found' });
    }

    const currentStart = contractDateText(current.date_from);
    const currentEnd = contractDateText(current.date_to);
    const currentType = current.type_name || bridge.contract_type || 'Contract of Service';
    const currentTypeId = current.contract_employment_type_id ?? bridge.contract_employment_type_id ?? null;
    const actor = contractActorOf(req);

    if (decision === 'renew') {
      const start = isoDateOrNull(b.engagement_date);
      const end = isoDateOrNull(b.separation_date);
      const typeName = b.employment_status_name
        ? String(b.employment_status_name).trim()
        : null;
      const fields = {};

      if (!start) fields.engagement_date = 'Enter a valid contract start date.';
      if (!end) fields.separation_date = 'Enter a valid contract end date.';
      if (start && end && end < start) {
        fields.separation_date = 'Contract end date cannot be earlier than the start date.';
      }
      if (start && current.date_from && start < currentStart) {
        fields.engagement_date = 'The new start date cannot be earlier than the current contract start date.';
      }
      // The renewed term is a NEW period: it must start after the current one
      // ends, so two contract periods can never overlap.
      if (start && current.date_to && start <= currentEnd) {
        fields.engagement_date = 'The new start date must be after the current contract end date.';
      }
      // Duplicate-renewal guard: a renewal must actually extend the contract.
      // Re-submitting the stored dates (or a shorter term) is rejected.
      if (end && current.date_to && end <= currentEnd) {
        fields.separation_date = 'The new end date must be later than the current contract end date.';
      }
      if (typeName && !CONTRACT_TYPE_NAMES.includes(typeName)) {
        fields.employment_status_name = 'Please choose a valid employment status.';
      }

      if (Object.keys(fields).length) {
        await connection.rollback();
        return res.status(400).json({
          error: Object.values(fields)[0],
          fields,
        });
      }

      // Resolve the renewed term's type first, so an unknown type aborts
      // before any write happens.
      let newType = currentType;
      let newTypeId = currentTypeId;
      if (typeName && typeName !== currentType) {
        const [[typeRow]] = await connection.query(
          'SELECT contract_employment_type_id FROM contract_employment_types WHERE type_name = ?',
          [typeName]
        );
        if (!typeRow) {
          await connection.rollback();
          return res.status(400).json({
            error: 'Please choose a valid employment status.',
            fields: { employment_status_name: 'Please choose a valid employment status.' },
          });
        }
        newType = typeName;
        newTypeId = typeRow.contract_employment_type_id;
      }

      // 1) Close current period. First row stays permanently original.
      // Keep first row permanently original. Every later superseded period is
      // explicitly renewed, regardless of its prior separation reason.
      await connection.query(
        `UPDATE contract_service_record csr
         SET separation_cause = CASE
           WHEN csr.contract_service_record_id = (
             SELECT first_record.contract_service_record_id
             FROM (
               SELECT MIN(contract_service_record_id) AS contract_service_record_id
               FROM contract_service_record
               WHERE contract_employment_id = ?
             ) first_record
           ) THEN 'Original Contract'
           ELSE 'Renewed'
         END
         WHERE csr.contract_service_record_id = ?`,
        [bridge.contract_employment_id, current.contract_service_record_id]
      );

      // 2) Insert the renewed term as a NEW period for the same personnel
      //    (linked through the same contract_employment bridge row). The
      //    parent contract_information is deliberately NOT rewritten.
      await connection.query(
        `INSERT INTO contract_service_record
           (contract_employment_id, date_from, date_to, separation_cause, contract_employment_type_id)
         VALUES (?, ?, ?, NULL, ?)`,
        [bridge.contract_employment_id, start, end, newTypeId]
      );

      // 3) Keep the bridge's type pointer current (lists / Archive read it).
      if (newTypeId !== currentTypeId) {
        await connection.query(
          'UPDATE contract_employment SET contract_employment_type_id = ? WHERE personnel_id = ?',
          [newTypeId, req.params.id]
        );
      }

      await recordContractHistory(
        connection,
        req.params.id,
        actor,
        `${currentType} · ${currentStart} – ${currentEnd}`,
        `${newType} · ${start} – ${end} · Renewed`,
        'renewed contract of service record'
      );

      await connection.commit();
      log.info('contract_renewed', {
        employeeId: req.params.id,
        start,
        end,
        contractType: newType,
      });

      return res.json({
        message: 'Contract renewed successfully',
        decision,
        contract: {
          engagement_date: start,
          separation_date: end,
          separation_cause: null,
          employment_status_name: newType,
        },
      });
    }

    // ── DO NOT RENEW ──────────────────────────────────────────────────────
    // The effective separation date is always the current Philippine date.
    // Every pooled session is pinned to +08:00 (config/db.js), so CURDATE()
    // answers in Manila whatever the server's own clock zone is; a date sent by
    // the client is ignored so a wrong client clock can never set it.
    const [[{ today }]] = await connection.query(
      'SELECT DATE_FORMAT(CURDATE(), "%Y-%m-%d") AS today'
    );
    const effectiveDate = today;

    const reason = String(b.separation_cause ?? '').trim();
    const fields = {};

    if (!reason) {
      fields.separation_cause = 'Choose a reason for separation.';
    } else if (!CONTRACT_SEPARATION_REASONS.includes(reason)) {
      fields.separation_cause = 'Please choose a valid reason for separation.';
    } else if (reason.length > CONTRACT_REASON_MAX) {
      fields.separation_cause = `Reason for separation must be ${CONTRACT_REASON_MAX} characters or fewer.`;
    }

    if (Object.keys(fields).length) {
      await connection.rollback();
      return res.status(400).json({
        error: Object.values(fields)[0],
        fields,
      });
    }

    // Archive first, with the same guarded soft state change POST
    // /employees/:id/archive uses. A record that is already archived / trashed
    // / deleted is left untouched, so repeated or overlapping requests cannot
    // create a second archive entry — and nothing is ever deleted.
    const [archived] = await connection.query(
      `UPDATE personnel
       SET archived_at = NOW(), trashed_at = NULL, deleted_at = NULL
       WHERE personnel_id = ?
         AND archived_at IS NULL
         AND trashed_at IS NULL
         AND deleted_at IS NULL`,
      [req.params.id]
    );

    if (!archived.affectedRows) {
      await connection.rollback();
      log.warn('contract_not_renew_already_archived', { employeeId: req.params.id });
      return res.status(409).json({
        error: 'This contract record is already archived.',
        alreadyArchived: true,
      });
    }

    // Close the current period: record the reason and stamp the effective
    // separation date as the period's end. No new period is created.
    await connection.query(
      `UPDATE contract_service_record
       SET separation_cause = ?, date_to = ?
       WHERE contract_service_record_id = ?`,
      [reason, effectiveDate, current.contract_service_record_id]
    );

    // Contract History: the decision itself.
    await recordContractHistory(
      connection,
      req.params.id,
      actor,
      `${currentType} · ${currentStart} – ${currentEnd}`,
      `${currentType} · ${currentStart} – ${effectiveDate} · ${reason} · Not renewed · Archived`,
      'marked contract as not renewed and archived it'
    );

    // Archive History: the same entry the Archive action leaves, so the History
    // page and the archived profile's banner name the actor behind the archive.
    await recordContractHistory(
      connection,
      req.params.id,
      actor,
      person.full_name || `Employee #${req.params.id}`,
      'Moved to Archive (data preserved)',
      'archived employee record'
    );

    await connection.commit();
    log.info('contract_marked_not_renewed', {
      employeeId: req.params.id,
      effectiveDate,
      reason,
      archived: true,
    });

    return res.json({
      message: 'Contract marked as not renewed and archived',
      decision,
      archived: true,
      contract: {
        engagement_date: currentStart === 'not set' ? null : currentStart,
        separation_date: effectiveDate,
        separation_cause: reason,
        employment_status_name: currentType,
      },
    });
  } catch (err) {
    await connection.rollback();
    log.error('contract_decision_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    return res.status(500).json({ error: 'Could not save this contract decision. Please try again.' });
  } finally {
    connection.release();
  }
};

// GET /employees/contract/:id/history — this contract record's decision history
// (renewals, non-renewals and profile updates) from audit_log, newest first.
exports.getContractHistory = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT audit_log_id AS history_id, action, old_value, new_value,
              performed_by, created_at
       FROM audit_log
       WHERE personnel_id = ? AND category = ?
       ORDER BY audit_log_id DESC
       LIMIT 50`,
      [req.params.id, MODULES.contract]
    );

    log.info('list_contract_history', { employeeId: req.params.id, count: rows.length });
    res.json(rows);
  } catch (err) {
    log.error('list_contract_history_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// PUT /employees/contract/:id/service-records/:recordId
exports.updateContractServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    const b = req.body || {};
    await connection.beginTransaction();
    transactionStarted = true;

    const [[target]] = await connection.query(
      `SELECT csr.contract_service_record_id, csr.date_from, csr.date_to
       FROM contract_service_record csr
       JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
       WHERE csr.contract_service_record_id = ? AND ce.personnel_id = ?
       FOR UPDATE`,
      [req.params.recordId, req.params.id]
    );
    if (!target) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Contract history record not found' });
    }

    // Remarks-only callers send just `separation_cause`; keep the stored
    // dates untouched instead of nulling them out. Date updates remain
    // possible for callers that send explicit values.
    const [result] = await connection.query(
      `UPDATE contract_service_record csr
       JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
       SET csr.date_from = ?,
           csr.date_to = ?,
           csr.separation_cause = ?
       WHERE csr.contract_service_record_id = ? AND ce.personnel_id = ?`,
      [
        typeof b.date_from === 'undefined' ? target.date_from : b.date_from || null,
        typeof b.date_to === 'undefined' ? target.date_to : b.date_to || null,
        b.separation_cause ?? null,
        req.params.recordId,
        req.params.id,
      ]
    );
    if (!result.affectedRows) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Contract history record not found' });
    }

    await connection.commit();
    transactionStarted = false;
    log.info('update_contract_service_record_ok', { employeeId: req.params.id, recordId: req.params.recordId });
    return res.json({ message: 'Contract record updated successfully' });
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    log.error('update_contract_service_record_failed', { employeeId: req.params.id, recordId: req.params.recordId, error: formatError(err) });
    return res.status(err.status || 500).json({ error: err.status ? err.message : 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

// GET /employees/contract/:id/service-records — EVERY contract period this
// personnel has held, chronological. No personnel-state filter: the history
// stays readable after the record is archived or trashed. The latest row is
// flagged is_current for display.
exports.getContractServiceRecords = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT csr.contract_service_record_id AS record_id,
              csr.date_from,
               csr.date_to,
               csr.separation_cause,
               CASE
                 WHEN csr.contract_service_record_id = first_record.first_id THEN 'Original Contract'
                 WHEN NULLIF(TRIM(csr.separation_cause), '') IS NOT NULL
                   AND LOWER(TRIM(csr.separation_cause)) NOT IN ('original contract', 'renewed')
                   THEN csr.separation_cause
                 WHEN csr.contract_service_record_id = latest_record.latest_id
                   AND p.archived_at IS NULL
                   AND p.trashed_at IS NULL
                   AND p.deleted_at IS NULL
                   AND NULLIF(TRIM(csr.separation_cause), '') IS NULL
                   THEN 'Current Contract'
                 WHEN LOWER(TRIM(csr.separation_cause)) = 'renewed' THEN 'Renewed'
                 ELSE NULL
               END AS remark,
              cet.type_name AS contract_type,
              (csr.contract_service_record_id = (
                SELECT MAX(x.contract_service_record_id)
                FROM contract_service_record x
                WHERE x.contract_employment_id = csr.contract_employment_id
              )) AS is_current
        FROM contract_service_record csr
         JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
         JOIN personnel p ON p.personnel_id = ce.personnel_id
        JOIN (
          SELECT contract_employment_id, MIN(contract_service_record_id) AS first_id,
                 MAX(contract_service_record_id) AS latest_id
          FROM contract_service_record
          GROUP BY contract_employment_id
        ) first_record ON first_record.contract_employment_id = csr.contract_employment_id
        JOIN (
          SELECT contract_employment_id, MAX(contract_service_record_id) AS latest_id
          FROM contract_service_record
          GROUP BY contract_employment_id
        ) latest_record ON latest_record.contract_employment_id = csr.contract_employment_id
       LEFT JOIN contract_employment_types cet
         ON cet.contract_employment_type_id = csr.contract_employment_type_id
       WHERE ce.personnel_id = ?
       ORDER BY csr.date_from IS NULL, csr.date_from, csr.contract_service_record_id`,
      [req.params.id]
    );

    log.info('list_contract_service_records', { employeeId: req.params.id, count: rows.length });
    res.json(rows);
  } catch (err) {
    log.error('list_contract_service_records_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// DELETE /employees/contract/:id/service-records/:recordId — remove one
// contract period without touching the parent contract or other periods.
exports.deleteContractServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;

    await connection.beginTransaction();
    transactionStarted = true;

    const [[target]] = await connection.query(
      `SELECT csr.contract_service_record_id
       FROM contract_service_record csr
       JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
       WHERE csr.contract_service_record_id = ? AND ce.personnel_id = ?
       FOR UPDATE`,
      [req.params.recordId, req.params.id]
    );
    if (!target) {
      await connection.rollback();
      transactionStarted = false;
      log.warn('delete_contract_service_record_not_found', {
        employeeId: req.params.id,
        recordId: req.params.recordId,
      });
      return res.status(404).json({ error: 'Contract history record not found' });
    }

    const [result] = await connection.query(
      `DELETE csr FROM contract_service_record csr
       JOIN contract_employment ce ON ce.contract_employment_id = csr.contract_employment_id
       WHERE csr.contract_service_record_id = ? AND ce.personnel_id = ?`,
      [req.params.recordId, req.params.id]
    );
    if (!result.affectedRows) {
      await connection.rollback();
      transactionStarted = false;
      log.warn('delete_contract_service_record_not_found', {
        employeeId: req.params.id,
        recordId: req.params.recordId,
      });
      return res.status(404).json({ error: 'Contract history record not found' });
    }

    await connection.commit();
    transactionStarted = false;
    log.info('delete_contract_service_record_ok', {
      employeeId: req.params.id,
      recordId: req.params.recordId,
    });
    return res.json({ message: 'Contract history record deleted successfully' });
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    log.error('delete_contract_service_record_failed', {
      employeeId: req.params.id,
      recordId: req.params.recordId,
      error: formatError(err),
    });
    return res.status(err.status || 500).json({ error: err.status ? err.message : 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// GET SINGLE EMPLOYEE
// =========================================================================

exports.getEmployeeById = async (req, res) => {
  try {
    // Official profile by id. Archived and trashed records are returned too,
    // so the Archive / Trash Bin can open the historical profile. The response
    // carries archived_at/trashed_at/deleted_at so the client can switch to
    // read-only mode; active lists are filtered elsewhere.
    const [rows] = await pool.query(
      `${employeeQuery} WHERE p.personnel_id = ? AND oe.official_employment_id IS NOT NULL`,
      [req.params.id]
    );
    if (!rows.length) {
      log.warn('get_employee_not_found', { employeeId: req.params.id });
      return res.status(404).json({ error: 'Employee not found' });
    }
    await attachTags(rows, req);
    log.info('get_employee', { employeeId: req.params.id, fullName: rows[0].full_name });
    res.json({
      ...rows[0],
      suspension: normalizeSuspensionField(rows[0].suspension),
      plantilla_item_no: plantillaNumber(rows[0]),
    });
  } catch (err) {
    log.error('get_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// CREATE EMPLOYEE
// =========================================================================

// Shared per-employee insert — runs against an already-transactional
// connection so it can be reused by both POST /employees and the bulk
// endpoint. Throws on failure; returns the new personnel_id.
async function createOneEmployee(connection, b) {
  // 0) Uniqueness pre-check: reject the row before touching the database if
  //    another active employee already holds this TIN.
  const duplicateTin = await findDuplicateTin(connection, b.tinNumber || b.tin);
  if (duplicateTin) {
    throw new DuplicateTinError(duplicateTinError(duplicateTin));
  }

  // 1) Base personnel row.
  const [personnel] = await connection.query(
    `INSERT INTO personnel
     (first_name, middle_name, last_name, suffix_name, sex, date_of_birth, civil_status, citizenship, tin_number, employment_type,
      maiden_last_name, maiden_first_name, maiden_middle_name, birthplace)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [b.firstName, b.middleName || null, b.lastName, b.suffixName || null, b.sex, nullableDate(b.dateOfBirth),
     b.civilStatus || null, b.citizenship || null, normalizeTin(b.tinNumber || b.tin) || null, b.employmentType || 'Official',
     b.maidenLastName || null, b.maidenFirstName || null, b.maidenMiddleName || null,
     b.birthplace || null]
  );
  const personnelId = personnel.insertId;

  // 2) Contact details (linked 1:1 by personnel_id).
  await connection.query(
    `INSERT INTO contact_information (personnel_id, email_address, mobile_number, address) VALUES (?, ?, ?, ?)`,
    [personnelId, b.emailAddress || null, b.mobileNumber || null, b.residentialAddress || null]);

  // 3) Eligibility — reuse existing row or create a new one.
  await setEligibility(connection, personnelId, b.eligibility);

  // 4) Employment records: contract OR official with plantilla.
  // Contract hires may send either the camelCase payload the Addform uses
  // (engagementDate/separationDate + statusName) or the snake_case variant.
  if (b.employmentType === 'Contract') {
    const engagementDate = b.engagementDate || b.dateHired || b.contract_start || b.contractStart || null;
    const separationDate = b.separationDate || b.contract_end || b.contractEnd || null;
    const separationCause = b.separationCause || null;
    // The first (and, until a renewal, only) contract period is the original
    // contract: mark it so renewals can keep that designation on the first row
    // while every later closed period is marked "Renewed".
    const initialSeparationCause = 'Original Contract';
    const statusName = b.statusName || null;

    let contractEmploymentTypeId = b.contractEmploymentTypeId || null;
    if (!contractEmploymentTypeId && statusName) {
      const [[typeRow]] = await connection.query(
        'SELECT contract_employment_type_id FROM contract_employment_types WHERE type_name = ?',
        [statusName]
      );
      contractEmploymentTypeId = typeRow?.contract_employment_type_id || null;
    }

    const [contract] = await connection.query(
      'INSERT INTO contract_information (date_hired, date_of_separation, separation_cause, position) VALUES (?, ?, ?, ?)',
      [nullableDate(engagementDate), nullableDate(separationDate), separationCause, b.position || null]
    );
    const [bridge] = await connection.query(
      'INSERT INTO contract_employment (personnel_id, contract_information_id, contract_employment_type_id) VALUES (?, ?, ?)',
      [personnelId, contract.insertId, contractEmploymentTypeId]
    );
    // The initial contract period is the first history row; renewals append
    // further rows to it instead of rewriting the parent contract_information.
    await connection.query(
      `INSERT INTO contract_service_record
         (contract_employment_id, date_from, date_to, separation_cause, contract_employment_type_id)
       VALUES (?, ?, ?, ?, ?)`,
      [bridge.insertId, nullableDate(engagementDate), nullableDate(separationDate), initialSeparationCause, contractEmploymentTypeId]
    );
  } else {
    if (!b.plantillaId) {
      throw new Error('Plantilla item is required for Official employees');
    }
    // Plantilla vacancy rule: one active official employee per item. The
    // guard locks the plantilla row FOR UPDATE, so a create racing a restore
    // of the same item serializes instead of double-assigning it.
    const occupant = await findPlantillaOccupant(connection, b.plantillaId, personnelId);
    if (occupant) {
      throw new PlantillaConflictError(
        plantillaConflictMessage(occupant, occupant.full_name, 'created')
      );
    }
    // 5) Official employment: assign the plantilla item.
    //    Appointment info and service records are added later via the
    //    Service Record form, so no initial record is seeded here.
    //    The Service Record is the single source of truth: the earliest
    //    record added there becomes the employee's Original Appointment.
    //    A new appointment always starts its own step cycle at Step 1 —
    //    it must NEVER inherit a step from a previous occupant.
    await connection.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, appointment_id, step) VALUES (?, ?, ?, 1)',
      [personnelId, b.plantillaId, null]
    );
    // Every plantilla employee owns a VL and an SL leave account from the
    // moment the official employment row exists. Accruals begin once the
    // Service Record supplies the date hired.
    await ensureLeaveAccounts(connection, personnelId);
  }

  return personnelId;
}

exports.createEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    // The Contract of Service Addform posts snake_case fields; map them onto
    // the canonical camelCase payload so validators and createOneEmployee
    // (which read firstName, tinNumber, emailAddress, mobileNumber, …) see
    // one shape regardless of which form submitted.
    if (b.first_name && !b.firstName) b.firstName = b.first_name;
    if (b.middle_name && !b.middleName) b.middleName = b.middle_name;
    if (b.last_name && !b.lastName) b.lastName = b.last_name;
    if (b.suffix_name && !b.suffixName) b.suffixName = b.suffix_name;
    if (b.date_of_birth && !b.dateOfBirth) b.dateOfBirth = b.date_of_birth;
    if (b.civil_status && !b.civilStatus) b.civilStatus = b.civil_status;
    if (b.tin_id && !b.tinNumber && !b.tin) b.tinNumber = b.tin_id;
    if (b.email && !b.emailAddress) b.emailAddress = b.email;
    if (b.contact_number && !b.mobileNumber) b.mobileNumber = b.contact_number;
    if (b.residential_address && !b.residentialAddress) b.residentialAddress = b.residential_address;
    if (b.maiden_first_name && !b.maidenFirstName) b.maidenFirstName = b.maiden_first_name;
    if (b.maiden_middle_name && !b.maidenMiddleName) b.maidenMiddleName = b.maiden_middle_name;
    if (b.maiden_last_name && !b.maidenLastName) b.maidenLastName = b.maiden_last_name;
    // Contract position (the role the holder was hired for).
    if (b.position_title && !b.position) b.position = b.position_title;

    await connection.beginTransaction();
    log.debug('create_employee_start', {
      employmentType: b.employmentType || 'Official',
      fields: Object.keys(b).filter((k) => !/pass|token|secret/i.test(k)),
    });

    // Registration only creates the person and, for Official hires, the
    // plantilla assignment. Employment history belongs to the Service Records
    // module, so no service record (including an Original Appointment) is
    // seeded here.
    const personnelId = await createOneEmployee(connection, b);

    await connection.commit();
    publish('employee.created', { id: personnelId });
    log.info('create_employee_ok', {
      personnelId,
      employmentType: b.employmentType || 'Official',
    });

    res.status(201).json({ message: 'Employee created successfully', personnelId });

    // Audit trail (fire-and-forget): recorded AFTER the response is sent so a
    // slow/failed audit insert never delays or breaks the create itself.
    const actor = resolveAuditActor(req.user);
    const employeeName = [b.firstName, b.lastName, b.suffixName].filter(Boolean).join(' ');
    logEmployeeEvent({
      personnelId,
      employeeName,
      action: b.employmentType === 'Contract' ? 'added contract of service' : 'added employee record',
      category: b.employmentType === 'Contract' ? MODULES.contract : MODULES.employee,
      newValue: employeeName,
      actor,
    });
  } catch (err) {
    await connection.rollback();
    // Duplicate TIN → 409 with a field error the form can show inline on the
    // TIN input, consistent with handleValidationErrors' { error, fields } shape.
    if (err instanceof PlantillaConflictError) {
      log.warn('create_employee_plantilla_conflict', { plantillaMessage: err.message });
      return res.status(409).json({ error: err.message });
    }
    if (err instanceof DuplicateTinError || err.code === 'ER_DUP_ENTRY') {
      log.warn('create_employee_duplicate_tin', {});
      return res.status(409).json({
        error: err instanceof DuplicateTinError ? err.message : 'This TIN is already registered to another employee.',
        fields: { tin: err instanceof DuplicateTinError ? err.message : 'This TIN is already registered to another employee.' },
      });
    }
    log.error('create_employee_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
  finally { connection.release(); }
};

// =========================================================================
// BULK CREATE EMPLOYEES
// =========================================================================

// Creates several employees from { employees: [...] } in one transaction.
// Valid rows are committed while rows that fail are reported by array index,
// so a partially-invalid batch still imports the good employees.
exports.bulkCreateEmployees = async (req, res) => {
  const employees = Array.isArray(req.body.employees) ? req.body.employees : [];
  const connection = await pool.getConnection();

  try {
    const created = [];
    const errors = {};

    // Process in smaller chunks to avoid transaction timeout and lock contention.
    // Each chunk runs in its own transaction so one failure doesn't roll back all.
    const CHUNK_SIZE = 20;

    for (let chunkStart = 0; chunkStart < employees.length; chunkStart += CHUNK_SIZE) {
      const chunk = employees.slice(chunkStart, chunkStart + CHUNK_SIZE);

      await connection.beginTransaction();
      try {
        for (let i = 0; i < chunk.length; i += 1) {
          const globalIndex = chunkStart + i;
          const b = chunk[i];
          try {
            const personnelId = await createOneEmployee(connection, b);
            created.push(personnelId);
          } catch (err) {
            errors[globalIndex] = safeBulkRowMessage(err);
          }
        }
        await connection.commit();
      } catch (err) {
        await connection.rollback();
        // Record errors for this entire chunk
        for (let i = 0; i < chunk.length; i += 1) {
          if (!(chunkStart + i in errors)) {
            errors[chunkStart + i] = safeBulkRowMessage(err);
          }
        }
        log.warn('bulk_create_chunk_failed', {
          chunkStart,
          chunkSize: chunk.length,
          error: formatError(err),
        });
      }
    }

    // One summary audit entry for the whole batch (avoids 200 single rows).
    const bulkActor = resolveAuditActor(req.user);
    await logSystemEvent({
      action: 'bulk import employees',
      description: `Imported ${created.length} of ${employees.length} employee(s)`,
      actor: bulkActor,
    });

    // One hint for the whole committed batch — clients re-fetch the list
    // anyway, so N events would only cause N identical refreshes.
    if (created.length) publish('employee.created', { id: created[0] });

    log.info('bulk_create_employees_ok', {
      requested: employees.length,
      created: created.length,
      failed: Object.keys(errors).length,
    });

    const fullySucceeded = created.length === employees.length;
    res.status(fullySucceeded ? 201 : 207).json({
      message: `Created ${created.length} of ${employees.length} employee(s)`,
      created,
      errors,
    });
  } catch (err) {
    log.error('bulk_create_employees_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// GET DROPDOWN OPTIONS
// =========================================================================

exports.getDropdownOptions = async (req, res) => {
  try {
    // Reference data + plantilla lists used to populate form selects.
    // vacantPlantillaItems = items NOT held by a non-deleted official employee.
    const [[employmentStatuses], [operatingUnits], [placesOfAssignment], [vacantPlantillaItems], [plantillaItems], [positions]] = await Promise.all([
      pool.query(`SELECT employment_status_id, status_initial,
        status_name AS employment_status_name FROM employment_statuses`),
      pool.query('SELECT operating_unit_id, operating_unit_initial, operating_unit_name FROM operating_unit'),
      pool.query('SELECT place_assignment_id AS place_id, place_name FROM place_assignment'),
      pool.query(`SELECT pl.plantilla_id, pos.position_id, pos.position_code, pos.position_title,
        pl.item_number, pl.plantilla_year, pl.salary_grade AS salary_grade_value,
        ac.area_code_number AS area_code, ac.area_name,
        atc.area_initial AS area_type_code, atc.area_type_name,
        plv.position_level_initial AS position_level_code, plv.position_level_name,
        ppa.ppa_attribution_id, ppa.attribute_value AS p_pa_attribute,
        pl.operating_unit_id, ou.operating_unit_name,
        pl.place_assignment_id AS place_id, pa2.place_name AS plantilla_place_name,
        'OSEC-DOTrB' AS office_code
        FROM plantilla_information pl
        JOIN positions pos ON pos.position_id = pl.position_id
        LEFT JOIN area_code ac ON ac.area_id = pl.area_id
        LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
        LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
        LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
        LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
        LEFT JOIN place_assignment pa2 ON pa2.place_assignment_id = pl.place_assignment_id
        WHERE pl.plantilla_id NOT IN (
          SELECT oe.plantilla_id
          FROM official_employment oe
          JOIN personnel p ON p.personnel_id = oe.personnel_id
          WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
        )
        ORDER BY pos.position_code, pl.item_number`),
        pool.query(`SELECT pl.plantilla_id, pos.position_id, pos.position_code, pos.position_title,
        pl.item_number, pl.plantilla_year, pl.salary_grade AS salary_grade_value,
        ac.area_code_number AS area_code, ac.area_name,
        atc.area_initial AS area_type_code, atc.area_type_name,
        plv.position_level_initial AS position_level_code, plv.position_level_name,
        ppa.ppa_attribution_id, ppa.attribute_value AS p_pa_attribute,
        pl.operating_unit_id, ou.operating_unit_name,
        pl.place_assignment_id AS place_id, pa2.place_name AS plantilla_place_name,
        'OSEC-DOTrB' AS office_code
        FROM plantilla_information pl
        JOIN positions pos ON pos.position_id = pl.position_id
        LEFT JOIN area_code ac ON ac.area_id = pl.area_id
        LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
        LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
        LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
        LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
        LEFT JOIN place_assignment pa2 ON pa2.place_assignment_id = pl.place_assignment_id
        ORDER BY pos.position_code, pl.item_number`),
        pool.query(`SELECT pos.position_id, pos.position_code, pos.position_title
        FROM positions pos
        ORDER BY pos.position_title`),
    ]);
      res.json({ employmentStatuses, operatingUnits, placesOfAssignment, vacantPlantillaItems, plantillaItems, positions });
    log.info('list_dropdowns', {
      employmentStatuses: employmentStatuses.length,
      operatingUnits: operatingUnits.length,
      placesOfAssignment: placesOfAssignment.length,
      vacantPlantillaItems: vacantPlantillaItems.length,
      plantillaItems: plantillaItems.length,
      positions: positions.length,
    });
  } catch (err) {
    log.error('list_dropdowns_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// GET VACANT PLANTILLA ITEMS (Full Plantilla Employee Data export)
// =========================================================================

// Plantilla items with no active official employee holder. The rows use the
// same plantilla field names as getAllEmployees so the Full Plantilla export
// can put them in the same table, grouped by organizational unit, with the
// plantilla information filled and the personal data left blank.
exports.getVacantPlantillaItems = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT pl.plantilla_id,
        pl.item_number, pl.plantilla_year, pl.salary_grade,
        pos.position_id, pos.position_code, pos.position_title,
        ou.operating_unit_id, ou.operating_unit_name,
        orgu.unit_code AS organizational_unit_code,
        orgu.unit_name AS organizational_unit_name,
        pa.place_assignment_id AS place_id, pa.place_name,
        ac.area_code_number AS area_code, ac.area_name,
        atc.area_initial AS area_type_code, atc.area_type_name,
        plv.position_level_initial AS position_level_code, plv.position_level_name,
        ppa.attribute_value AS p_pa_attribute
      FROM plantilla_information pl
      JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
      LEFT JOIN organizational_units orgu ON orgu.id = pl.organizational_unit_id
      LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
      LEFT JOIN area_code ac ON ac.area_id = pl.area_id
      LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
      LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
      LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
      WHERE pl.plantilla_id NOT IN (
        SELECT oe.plantilla_id
        FROM official_employment oe
        JOIN personnel p ON p.personnel_id = oe.personnel_id
        WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
      )
      ORDER BY orgu.unit_code, pos.position_code, pl.item_number
    `);

    res.json({
      data: rows.map((row) => ({
        ...row,
        plantilla_item_no: plantillaNumber(row),
        vacant: true,
      })),
    });
  } catch (err) {
    log.error('list_vacant_plantilla_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// DELETE EMPLOYEE (soft delete)
// =========================================================================

exports.deleteEmployee = async (req, res) => {
  try {
    if (await rejectActiveSuspension(res, req.params.id)) return;

    // Soft delete — sets deleted_at; related rows stay intact so the
    // employee's history can be restored later. archived_at is cleared so an
    // archived record lands in the Trash list (which requires
    // archived_at IS NULL); otherwise it would match neither list.
    const [result] = await pool.query(
      'UPDATE personnel SET deleted_at = NOW(), archived_at = NULL WHERE personnel_id = ? AND deleted_at IS NULL',
      [req.params.id]
    );
    if (!result.affectedRows) {
      log.warn('delete_employee_not_found', { employeeId: req.params.id });
      return res.status(404).json({ error: 'Employee not found' });
    }
    publish('employee.deleted', { id: req.params.id });
    log.info('delete_employee_ok', { employeeId: req.params.id, softDelete: true });
    res.json({ message: 'Employee deleted successfully' });

    const [rows] = await pool.query(
      'SELECT first_name, last_name, suffix_name FROM personnel WHERE personnel_id = ?',
      [req.params.id]
    );
    const row = rows[0];
    logEmployeeEvent({
      personnelId: req.params.id,
      action: 'removed employee record',
      category: MODULES.employee,
      oldValue: row
        ? [row.first_name, row.last_name, row.suffix_name].filter(Boolean).join(' ')
        : `Employee #${req.params.id}`,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    log.error('delete_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// UPDATE EMPLOYEE
// =========================================================================

exports.updateEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    // One transaction for the whole profile save: previously the personnel
    // UPDATE committed immediately, so a later plantilla/eligibility failure
    // answered 400/404 with the profile already half-saved.
    await connection.beginTransaction();

    if (await rejectHistoricalWrite(res, req.params.id, connection)) {
      await connection.rollback();
      return;
    }
    const b = req.body;
    // Classification guard: contract personnel are edited through
    // PUT /employees/contract/:id, never through the official endpoint.
    const [[personnelRow]] = await connection.query(
      'SELECT employment_type FROM personnel WHERE personnel_id = ?',
      [req.params.id]
    );
    if (!personnelRow) {
      await connection.rollback();
      return res.status(404).json({ error: 'Employee not found' });
    }
    if (personnelRow.employment_type === 'Contract') {
      await connection.rollback();
      return res.status(400).json({
        error: 'This person is a Contract of Service employee — use the Contract of Service page to edit them.',
      });
    }
    // 0) Uniqueness pre-check: reject the change if another active employee
    //    already holds this TIN (the employee's own row is excluded).
    const duplicateTin = await findDuplicateTin(connection, b.tin || b.tin_number, req.params.id);
    if (duplicateTin) {
      const message = duplicateTinError(duplicateTin);
      log.warn('update_employee_duplicate_tin', { employeeId: req.params.id });
      await connection.rollback();
      return res.status(409).json({ error: message, fields: { tin: message } });
    }

    // Snapshot the employee's name + current values BEFORE the update so the
    // audit entry can show who was changed and which fields moved.
    const [beforeRows] = await connection.query(
      'SELECT first_name, middle_name, last_name, suffix_name, maiden_first_name, maiden_middle_name, maiden_last_name, sex, date_of_birth, civil_status, citizenship, tin_number FROM personnel WHERE personnel_id = ?',
      [req.params.id]
    );
    const before = beforeRows[0];

    // 1) Update basic personnel fields.
    const [result] = await connection.query(`UPDATE personnel SET
        first_name = ?, middle_name = ?, last_name = ?, suffix_name = ?, sex = ?, date_of_birth = ?,
        civil_status = ?, citizenship = ?, tin_number = ?,
        maiden_first_name = ?, maiden_middle_name = ?, maiden_last_name = ?, birthplace = ?
       WHERE personnel_id = ?`,
      [b.first_name, b.middle_name || null,
       b.last_name, b.suffix_name || null, b.sex, b.date_of_birth,
       b.civil_status_code || null, b.citizenship_code || null, normalizeTin(b.tin) || null,
       b.maiden_first_name || null, b.maiden_middle_name || null, b.maiden_last_name || null,
       b.birthplace || null, req.params.id]);
    if (!result.affectedRows) {
      log.warn('update_employee_not_found', { employeeId: req.params.id });
      await connection.rollback();
      return res.status(404).json({ error: 'Employee not found' });
    }

    // 2) If a new plantilla item was chosen, re-point the official employment.
    if (b.plantillaId) {
      const [[plantilla]] = await connection.query(
        'SELECT plantilla_id FROM plantilla_information WHERE plantilla_id = ?',
        [b.plantillaId]
      );
      if (!plantilla) {
        log.warn('update_employee_bad_plantilla', { employeeId: req.params.id, plantillaId: b.plantillaId });
        await connection.rollback();
        return res.status(400).json({ error: 'Selected Plantilla Item not found' });
      }

      // One active official per item: this path used to check only that the
      // item exists, so the API could put two active employees on the same
      // plantilla item. The guard locks the item row for the transaction.
      const occupant = await findPlantillaOccupant(connection, b.plantillaId, req.params.id);
      if (occupant) {
        log.warn('update_employee_plantilla_conflict', {
          employeeId: req.params.id,
          plantillaId: b.plantillaId,
          occupantId: occupant.personnel_id,
        });
        await connection.rollback();
        return res.status(409).json({
          error: plantillaConflictMessage(occupant, occupant.full_name, 'updated'),
        });
      }

      const [employmentResult] = await connection.query(
        'UPDATE official_employment SET plantilla_id = ? WHERE personnel_id = ?',
        [b.plantillaId, req.params.id]
      );
      if (!employmentResult.affectedRows) {
        log.warn('update_employee_no_employment', { employeeId: req.params.id });
        await connection.rollback();
        return res.status(400).json({ error: 'Employee has no official employment record' });
      }
      log.info('update_employee_repointed_plantilla', {
        employeeId: req.params.id,
        plantillaId: b.plantillaId,
      });
    }
    // 3) Eligibility. Only touched when the key is present, so a caller that
    // doesn't manage eligibility (partial update) leaves it untouched. An
    // empty string clears the link.
    if (Object.prototype.hasOwnProperty.call(b, 'eligibility')) {
      await setEligibility(connection, req.params.id, b.eligibility);
    }

    const hasContactField =
      Object.prototype.hasOwnProperty.call(b, 'email_address') ||
      Object.prototype.hasOwnProperty.call(b, 'mobile_number') ||
      Object.prototype.hasOwnProperty.call(b, 'residential_address');
    if (hasContactField) {
      const normalizeMobile = (value) => {
        const digits = String(value || '').replace(/\D/g, '');
        if (!digits) return null;
        if (digits.startsWith('639') && digits.length === 12) return `+${digits}`;
        if (digits.startsWith('09') && digits.length === 11) return `+63${digits.slice(1)}`;
        if (digits.startsWith('9') && digits.length === 10) return `+63${digits}`;
        return String(value || '').trim() || null;
      };
      const [contactRows] = await connection.query(
        'SELECT personnel_id FROM contact_information WHERE personnel_id = ?',
        [req.params.id]
      );
      if (contactRows.length) {
        const updates = [];
        const params = [];
        if (Object.prototype.hasOwnProperty.call(b, 'email_address')) {
          updates.push('email_address = ?');
          params.push(b.email_address || null);
        }
        if (Object.prototype.hasOwnProperty.call(b, 'mobile_number')) {
          updates.push('mobile_number = ?');
          params.push(normalizeMobile(b.mobile_number));
        }
        if (Object.prototype.hasOwnProperty.call(b, 'residential_address')) {
          updates.push('address = ?');
          params.push(b.residential_address || null);
        }
        if (updates.length) {
          params.push(req.params.id);
          await connection.query(
            `UPDATE contact_information SET ${updates.join(', ')} WHERE personnel_id = ?`,
            params
          );
        }
      } else {
        await connection.query(
          'INSERT INTO contact_information (personnel_id, email_address, mobile_number, address) VALUES (?, ?, ?, ?)',
          [
            req.params.id,
            Object.prototype.hasOwnProperty.call(b, 'email_address') ? (b.email_address || null) : null,
            Object.prototype.hasOwnProperty.call(b, 'mobile_number') ? normalizeMobile(b.mobile_number) : null,
            Object.prototype.hasOwnProperty.call(b, 'residential_address') ? (b.residential_address || null) : null,
          ]
        );
      }
    }

    await connection.commit();
    publish('employee.updated', { id: req.params.id });

    log.info('update_employee_ok', { employeeId: req.params.id, plantillaReassigned: Boolean(b.plantillaId) });
    res.json({ message: 'Employee updated successfully' });

    // Audit trail: derive the changed-field list from the before/after rows.
    if (before) {
      const FIELD_LABELS = {
        first_name: 'First Name',
        middle_name: 'Middle Name',
        maiden_name: 'Maiden Name',
        last_name: 'Last Name',
        suffix_name: 'Suffix',
        sex: 'Sex',
        date_of_birth: 'Date of Birth',
        civil_status: 'Civil Status',
        citizenship: 'Citizenship',
        tin_number: 'TIN',
      };
      const after = {
        first_name: b.first_name,
        middle_name: b.middle_name || null,
        maiden_name: maidenNameOf(b),
        last_name: b.last_name,
        suffix_name: b.suffix_name || null,
        sex: b.sex,
        date_of_birth: b.date_of_birth,
        civil_status: b.civil_status_code || null,
        citizenship: b.citizenship_code || null,
        tin_number: normalizeTin(b.tin) || null,
      };
      const beforeView = { ...before, maiden_name: maidenNameOf(before) };
      const changedFields = Object.keys(FIELD_LABELS).filter(
        (key) => String(beforeView[key] ?? '') !== String(after[key] ?? '')
      );
      const employeeName = [before.first_name, before.middle_name, before.last_name, before.suffix_name]
        .filter(Boolean).join(' ');
      logEmployeeEvent({
        personnelId: req.params.id,
        employeeName,
        action: 'updated employee profile',
        category: MODULES.employee,
        newValue: changedFields.length
          ? changedFields.map((key) => FIELD_LABELS[key]).join(', ')
          : 'No field changes',
        actor: resolveAuditActor(req.user),
      });
    }
  } catch (err) {
    await connection.rollback().catch(() => { /* no transaction left to roll back */ });
    // Safety net for the race window between the pre-check and the UPDATE —
    // also covers a DB-level UNIQUE constraint on tin_number if one exists.
    if (err.code === 'ER_DUP_ENTRY') {
      log.warn('update_employee_duplicate_tin', { employeeId: req.params.id, source: 'db_constraint' });
      const message = 'This TIN is already registered to another employee.';
      return res.status(409).json({ error: message, fields: { tin: message } });
    }
    log.error('update_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not save this employee. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — GET HISTORY
// =========================================================================

exports.getServiceRecordHistory = async (req, res) => {
  try {
    // Full service history for one employee with status, station, and
    // position title resolved for display. suspension_id exposes the
    // reliable database link to an active suspension (personnel_suspension
    // .service_record_id), so the frontend and every caller can tell which
    // entries are managed by the Suspension module — no date/text matching.
    const [rows] = await pool.query(
      `SELECT sr.*, es.status_name AS status, sr.station_name AS station, pos.position_title,
              ps.suspension_id AS suspension_id
      FROM service_record sr
      JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
      LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
      LEFT JOIN plantilla_information pl ON pl.plantilla_id = COALESCE(sr.plantilla_id, oe.plantilla_id)
      LEFT JOIN positions pos ON pos.position_id = pl.position_id
      LEFT JOIN (
        SELECT service_record_id, MIN(suspension_id) AS suspension_id
        FROM personnel_suspension
        WHERE service_record_id IS NOT NULL AND removed_at IS NULL
        GROUP BY service_record_id
      ) ps ON ps.service_record_id = sr.service_record_id
      WHERE oe.personnel_id = ? AND sr.voided_at IS NULL
      ORDER BY sr.date_from, sr.service_record_id`, [req.params.id]);
    log.info('list_service_records', { employeeId: req.params.id, count: rows.length });
    res.json(rows);
  } catch (err) {
    log.error('list_service_records_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// SERVICE RECORD — APPEND (promotion / new entry)
// =========================================================================

exports.appendServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    if (await rejectSuspendedWrite(res, req.params.id, connection)) return;
    const b = req.body;
    const dateFrom = b.dateFrom && String(b.dateFrom).trim();

    // Load the employee's official employment row for the plantilla/step links.
    const [[employment]] = await connection.query(
      'SELECT official_employment_id, plantilla_id, step FROM official_employment WHERE personnel_id = ?',
      [req.params.id]
    );
    if (!employment) {
      log.warn('append_service_record_no_employment', { employeeId: req.params.id });
      return res.status(400).json({ error: 'Employee has no official employment record' });
    }

    await connection.beginTransaction();

    const requestedStep =
      b.step === undefined || b.step === null || String(b.step).trim() === ''
        ? null
        : Number(b.step);

    if (requestedStep !== null && !Number.isInteger(requestedStep)) {
      await connection.rollback();
      log.warn('append_service_record_invalid_step', { employeeId: req.params.id, step: b.step });
      return res.status(400).json({ error: 'Step must be a whole number.' });
    }

    // The step ladder tops out at Step 8 (matches the frontend's STEP_OPTIONS).
    // Reject anything higher so the backend never stores an out-of-range step.
    const MAX_STEP = 8;
    if (requestedStep !== null && requestedStep > MAX_STEP) {
      await connection.rollback();
      log.warn('append_service_record_step_too_high', { employeeId: req.params.id, step: requestedStep });
      return res.status(400).json({ error: `Step cannot exceed ${MAX_STEP}.` });
    }
    if (requestedStep !== null && requestedStep < 1) {
      await connection.rollback();
      log.warn('append_service_record_step_too_low', { employeeId: req.params.id, step: requestedStep });
      return res.status(400).json({ error: 'Step must be at least 1.' });
    }

    // Load the employee's service records (newest first) to pick a promotion
    // baseline: the open record is closed out, and any value the caller didn't
    // supply can carry over from it. An employee whose only record is a closed
    // historical entry still has a baseline (the newest record), so they remain
    // promotable; only an employee with no service records at all is ineligible.
    const [recordRows] = await connection.query(
      `SELECT service_record_id, date_to, designation, salary, employment_status_id,
              separation_cause, station_name, plantilla_id,
              DATE_FORMAT(date_from, '%Y-%m-%d') AS date_from_iso,
              DATE_FORMAT(date_to, '%Y-%m-%d') AS date_to_iso
       FROM service_record
       WHERE official_employment_id = ? AND voided_at IS NULL
       ORDER BY date_from DESC, service_record_id DESC
       FOR UPDATE`,
      [employment.official_employment_id]
    );
    const openRecord = selectPromotionBaseline(recordRows);
    if (!openRecord) {
      await connection.rollback();
      log.warn('append_service_record_no_service_record', {
        employeeId: req.params.id,
        officialEmploymentId: employment.official_employment_id,
        dateFrom,
      });
      return res.status(400).json({ error: 'Employee has no service record to promote from' });
    }

    // A step increment must move the employee UP the step ladder: the
    // requested step has to be strictly higher than the step currently on
    // file. The current step is derived from the recorded personnel actions
    // (same rule the profile reads display — deriveCurrentStep) so the guard
    // agrees with what the employee's history actually says; when the history
    // declares no step action, the official_employment counter is the only
    // signal available and is used as-is. (Promotions to a new position reset
    // the ladder — the backend forces Step 1 there — so they are exempt.)
    const derivedStep = deriveCurrentStep(
      recordRows,
      openRecord.date_from_iso || null
    );
    const currentStep =
      derivedStep !== null ? derivedStep : Number(employment.step);

    const personnelActionType = ['APPOINTMENT', 'PROMOTION', 'STEP_INCREMENT', 'REASSIGNMENT', 'TRANSFER', 'SEPARATION', 'OTHER'].includes(
      String(b.personnelActionType || '').toUpperCase()
    )
      ? String(b.personnelActionType).toUpperCase()
      : b.plantillaId
        ? 'PROMOTION'
        : requestedStep !== null
          ? 'STEP_INCREMENT'
          : 'APPOINTMENT';

    if (
      !b.plantillaId &&
      requestedStep !== null &&
      currentStep !== null &&
      requestedStep <= currentStep
    ) {
      await connection.rollback();
      log.warn('append_service_record_step_not_higher', {
        employeeId: req.params.id,
        requestedStep,
        currentStep,
      });
      return res.status(400).json({
        error: `Step increment must be higher than the current step (Step ${currentStep}).`,
      });
    }

    // Resolve employment status by id or status name.
    let employmentStatusId = b.employmentStatusId || null;
    if (!employmentStatusId && b.employmentStatusName) {
      const [[status]] = await connection.query(
        'SELECT employment_status_id FROM employment_statuses WHERE status_name = ?',
        [b.employmentStatusName]
      );
      employmentStatusId = status?.employment_status_id || null;
      if (!employmentStatusId) {
        await connection.rollback();
        log.warn('append_service_record_unknown_status', { employeeId: req.params.id, statusName: b.employmentStatusName });
        return res.status(400).json({ error: 'Please select a valid employment status.' });
      }
    }

    let designation = b.designation || null;
    let salary = nullableSalary(b.salary);
    // An explicitly supplied salary must be a real amount — zero means no
    // pay at all, which is a caller mistake. Omitting salary carries over
    // the current one instead.
    if (salary !== null && salary <= 0) {
      await connection.rollback();
      log.warn('append_service_record_bad_salary', { employeeId: req.params.id, salary });
      return res.status(400).json({ error: 'New salary must be greater than 0.' });
    }
    // The Service Record table's "Station / Place of Assignment" column
    // renders station_name. The Promote form sends no typed station, so the
    // selected plantilla's place name is used below; other callers may still
    // pass stationName (or the legacy officeEntityDivision key).
    let stationName = b.officeEntityDivision || b.stationName || null;

    // If promoting to a plantilla item, prefill designation/station from
    // that item and update the official_employment link + step. A promotion
    // to a NEW position always restarts the step cycle at Step 1 — the old
    // position's step is never carried over (it stays in the closed service
    // record). Salary is NOT taken from the item's salary grade — a grade
    // number is not an annual salary amount, so the salary carries over
    // instead.
    if (b.plantillaId) {
      const [[plantilla]] = await connection.query(
        `SELECT pos.position_title, pa.place_name AS place_name
         FROM plantilla_information pl
         JOIN positions pos ON pos.position_id = pl.position_id
         LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
         WHERE pl.plantilla_id = ?`,
        [b.plantillaId]
      );
      if (plantilla) {
        designation = designation || plantilla.position_title;
        // Promote supplies no station, so the item's fixed place of assignment
        // wins. An explicit station from another caller still takes priority.
        stationName = stationName || plantilla.place_name || null;
      } else {
        // The item does not exist (or has no position row) — never silently
        // promote without the plantilla data the selection promised.
        await connection.rollback();
        log.warn('append_service_record_plantilla_missing', { employeeId: req.params.id, plantillaId: b.plantillaId });
        return res.status(400).json({ error: 'The selected Plantilla item was not found. Please select a valid item.' });
      }

      // One ACTIVE official employee per plantilla item: refuse to promote
      // onto a held item, including the case where another employee claimed
      // it between the form's dropdown load and this submission.
      const occupant = await findPlantillaOccupant(
        connection,
        b.plantillaId,
        Number(req.params.id)
      );
      if (occupant) {
        await connection.rollback();
        log.warn('append_service_record_plantilla_occupied', {
          employeeId: req.params.id,
          plantillaId: b.plantillaId,
          occupantId: occupant.personnel_id,
        });
        return res.status(409).json({
          error: plantillaConflictMessage(occupant, occupant.full_name, 'promoted'),
        });
      }

      await connection.query(
        'UPDATE official_employment SET plantilla_id = ?, step = 1 WHERE official_employment_id = ?',
        [b.plantillaId, employment.official_employment_id]
      );
    } else if (personnelActionType === 'PROMOTION') {
      // A promotion that does not move to a new plantilla item still restarts
      // the step ladder at Step 1 under the applicable compensation rule.
      await connection.query(
        'UPDATE official_employment SET step = 1 WHERE official_employment_id = ?',
        [employment.official_employment_id]
      );
    } else if (b.step || requestedStep !== null) {
      await connection.query(
        'UPDATE official_employment SET step = ? WHERE official_employment_id = ?',
        [b.step || requestedStep, employment.official_employment_id]
      );
    }

    // The ledger must stay chronological: the promotion date cannot precede
    // the open record's start date, otherwise closing it a day earlier would
    // produce an inverted date range.
    if (openRecord.date_from_iso && String(dateFrom) < openRecord.date_from_iso) {
      await connection.rollback();
      log.warn('append_service_record_date_before_open', {
        employeeId: req.params.id,
        dateFrom,
        openRecordStart: openRecord.date_from_iso,
      });
      return res.status(400).json({
        error: `Promotion date cannot be earlier than the current service record's start date (${openRecord.date_from_iso}).`,
      });
    }

    // When the baseline record is already closed, the new appointment must
    // start after it ended, otherwise the two service periods would overlap.
    if (openRecord.date_to_iso && String(dateFrom) <= openRecord.date_to_iso) {
      await connection.rollback();
      log.warn('append_service_record_date_overlaps_record', {
        employeeId: req.params.id,
        dateFrom,
        baselineEnd: openRecord.date_to_iso,
      });
      return res.status(400).json({
        error: `Promotion date must be after the last service record ended (${openRecord.date_to_iso}).`,
      });
    }

    // Carry over anything still unset from the open record so a promotion
    // without a plantilla item (same position / step increment) still
    // produces a complete service record row that matches the old one.
    designation = designation || openRecord.designation || null;
    salary = salary ?? openRecord.salary ?? null;
    stationName = stationName || openRecord.station_name || null;
    employmentStatusId = employmentStatusId || openRecord.employment_status_id || null;

    // Close out the baseline record one day before the new entry's start date,
    // recording why the period ended in the service record's Date/Cause
    // column ("Step Increment (Step X → Step Y)" / "Promotion"), unless
    // the caller supplied its own cause. A record that was already closed is
    // left untouched — there is no open period to close.
    const closeCause =
      b.separationCause ||
      (b.plantillaId
        ? 'Promotion'
        : requestedStep !== null
          ? currentStep !== null
            ? `Step Increment (Step ${currentStep} → Step ${requestedStep})`
            : `Step Increment (Step ${requestedStep})`
          : null);

    // Record the item this period actually occupied before the employment
    // link moves. Legacy rows have no plantilla_id; without backfilling it
    // here, voiding the promotion would leave nothing to restore and the
    // profile would stay on the promoted item. Do this for an already-closed
    // baseline too, since it is still the record a void would fall back to.
    await connection.query(
      'UPDATE service_record SET plantilla_id = COALESCE(plantilla_id, ?) WHERE service_record_id = ?',
      [employment.plantilla_id, openRecord.service_record_id]
    );

    if (openRecord.date_to == null) {
      await connection.query(
        `UPDATE service_record
         SET date_to = DATE_SUB(?, INTERVAL 1 DAY),
             separation_cause = ?
         WHERE service_record_id = ?`,
        [dateFrom, closeCause, openRecord.service_record_id]
      );
    }

    // Insert the new (open) service record row. The plantilla item is stored on
    // the record itself so Position Title History can link this appointment to
    // the exact item later (historical rows written before this column existed
    // stay NULL — they are matched by title/station instead).
    const recordPlantillaId = b.plantillaId || employment.plantilla_id || null;
    const [newRecord] = await connection.query(
      `INSERT INTO service_record
       (official_employment_id, date_from, date_to, designation, employment_status_id,
        salary, station_name, leave_without_pay, separation_date, separation_cause, plantilla_id,
        personnel_action_type)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [employment.official_employment_id, dateFrom, designation, employmentStatusId, salary,
       stationName, b.leaveWithoutPay || 'None', b.separationDate || null, b.separationCause || null,
       recordPlantillaId, personnelActionType]
    );

    // The Original Appointment is an explicit flag: when the new record is
    // flagged, move the one-per-employee flag onto it. Never move an existing
    // flag through this unauthenticated append path — the audited correction
    // endpoint owns that move, so an API caller cannot strip the protection
    // off the original record and then void it.
    if (b.isOriginalAppointment) {
      const [[existingOriginal]] = await connection.query(
        'SELECT service_record_id FROM service_record WHERE official_employment_id = ? AND is_original_appointment = 1 AND voided_at IS NULL LIMIT 1',
        [employment.official_employment_id]
      );
      if (existingOriginal) {
        await connection.rollback();
        log.warn('append_service_record_original_appointment_protected', {
          employeeId: req.params.id,
          existingOriginalRecordId: existingOriginal.service_record_id,
        });
        return res.status(409).json({ error: ORIGINAL_APPOINTMENT_PROTECTED_ERROR });
      }
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 0 WHERE official_employment_id = ? AND service_record_id <> ?',
        [employment.official_employment_id, newRecord.insertId]
      );
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?',
        [newRecord.insertId]
      );
    }

    // The new record is now authoritative; recalculate the persisted links in
    // this transaction so a later void/edit can reconstruct the same state.
    await reconcileOfficialEmploymentFromServiceRecords(connection, employment.official_employment_id);

    await connection.commit();
    publish('employee.updated', { id: req.params.id });
    log.info('append_service_record_ok', {
      employeeId: req.params.id,
      officialEmploymentId: employment.official_employment_id,
      dateFrom,
      closedRecordId: openRecord.service_record_id,
      newRecordId: newRecord.insertId,
      plantillaId: b.plantillaId || null,
      salary,
    });
    res.status(201).json({ message: 'Service record appended successfully' });

    // Audit trail: promotion / step increment / new service entry.
    const [empRows] = await pool.query(
      'SELECT first_name, middle_name, last_name, suffix_name FROM personnel WHERE personnel_id = ?',
      [req.params.id]
    );
    const emp = empRows[0];
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: emp
        ? [emp.first_name, emp.last_name, emp.suffix_name].filter(Boolean).join(' ')
        : `Employee #${req.params.id}`,
      action: b.plantillaId ? 'promotion recorded' : 'service record updated',
      category: MODULES.serviceRecord,
      newValue: `${designation || 'Position unchanged'} — effective ${dateFrom}`,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    log.error('append_service_record_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    if (!res.headersSent) {
      reconciliationConflict(res, err) ||
        res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
    }
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — ADD PREVIOUS (historical entries)
// =========================================================================

exports.addPreviousServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    const records = Array.isArray(req.body.records) ? req.body.records : [];

    const { getActiveSuspension, isRangeInSuspension } = require('../utils/suspensionGuard');
    const activeSuspension = await getActiveSuspension(req.params.id, connection);
    if (activeSuspension) {
      const normalizedForCheck = records.map((record) => ({
        dateFrom: (record.dateFrom && String(record.dateFrom).trim()) || null,
        dateTo: (record.dateTo && String(record.dateTo).trim()) || null,
      }));
      if (normalizedForCheck.some((r) => isRangeInSuspension(r.dateFrom, r.dateTo, activeSuspension))) {
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }
    log.debug('add_previous_records_start', {
      employeeId: req.params.id,
      batchSize: records.length,
    });

    // Trim date strings before insert. Blank dates are normalized to null:
    // MySQL strict mode rejects '' for a DATE column, and a blank Date From
    // is legitimate for legacy records whose start date is unknown.
    const normalizedRecords = records.map((record) => ({
      ...record,
      dateFrom: (record.dateFrom && String(record.dateFrom).trim()) || null,
      dateTo: (record.dateTo && String(record.dateTo).trim()) || null,
    }));

    const [[employment]] = await connection.query(
      'SELECT official_employment_id FROM official_employment WHERE personnel_id = ?',
      [req.params.id]
    );
    if (!employment) {
      log.warn('add_previous_records_no_employment', { employeeId: req.params.id });
      return res.status(400).json({ error: 'Employee has no official employment record' });
    }

    await connection.beginTransaction();
    transactionStarted = true;

    // Insert each historical record sequentially inside the transaction.
    const insertedIds = [];
    for (const record of normalizedRecords) {
      const stationName = (record.station ?? record.placeOfAssignment ?? '').trim() || null;

      // Resolve employment status by id or by matching name.
      let employmentStatusId = record.employmentStatusId || null;
      if (!employmentStatusId && record.employmentStatusName) {
        const [[status]] = await connection.query(
          'SELECT employment_status_id FROM employment_statuses WHERE status_name = ?',
          [record.employmentStatusName]
        );
        employmentStatusId = status?.employment_status_id || null;
      }

      const [result] = await connection.query(
        `INSERT INTO service_record
         (official_employment_id, date_from, date_to, designation, employment_status_id,
          salary, station_name, leave_without_pay, separation_date, separation_cause,
          personnel_action_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          employment.official_employment_id,
          record.dateFrom,
          record.dateTo || null,
          (record.designation ?? '').trim() || null,
          employmentStatusId,
          nullableSalary(record.salary),
          stationName,
          record.leaveWithoutPay || 'None',
          record.separationDate || null,
          record.separationCause || null,
          record.personnelActionType || 'APPOINTMENT',
        ]
      );
      insertedIds.push(result.insertId);
    }

    // Ledger rule: a record with no end date means "Present" — it ends the
    // day before the next record starts. When the batch adds dated records,
    // close every still-open record that now has a successor; the newest
    // record stays open and displays as "Present" in the UI. Encoded end
    // dates are never overwritten, so real gaps (e.g. separated service)
    // are preserved.
    const batchHasDates = normalizedRecords.some((record) => record.dateFrom);
    if (batchHasDates) {
      await connection.query(
        `UPDATE service_record sr
         JOIN (
           SELECT a.service_record_id,
                  (SELECT MIN(b.date_from) FROM service_record b
                   WHERE b.official_employment_id = a.official_employment_id
                     AND b.voided_at IS NULL
                     AND b.date_from > a.date_from) AS next_from
           FROM service_record a
           WHERE a.official_employment_id = ?
             AND a.voided_at IS NULL
             AND a.date_to IS NULL
             AND a.date_from IS NOT NULL
         ) open_record ON open_record.service_record_id = sr.service_record_id
         SET sr.date_to = DATE_SUB(open_record.next_from, INTERVAL 1 DAY)
         WHERE open_record.next_from IS NOT NULL`,
        [employment.official_employment_id]
      );
    }

    // End-of-service details live in their own table keyed to the employment
    // (never merged into an appointment row). Upsert so re-saving the form
    // edits the stored details instead of duplicating them.
    const separation = req.body.separation;
    if (separation && typeof separation === 'object') {
      const separationDate = (separation.date && String(separation.date).trim()) || null;
      const separationReason = String(separation.reason ?? '').trim() || null;
      if (separationDate || separationReason) {
        await connection.query(
          `INSERT INTO service_record_separation
             (official_employment_id, separation_date, separation_reason)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE
             separation_date = VALUES(separation_date),
             separation_reason = VALUES(separation_reason)`,
          [employment.official_employment_id, separationDate, separationReason]
        );
      }
    }

    // Honor an explicit Original Appointment flag within the batch — but only
    // when the employee has no Original Appointment yet. Moving an existing
    // flag is an edit-table action, so it is rejected here.
    const flaggedIndex = normalizedRecords.findIndex((record) => record.isOriginalAppointment);
    if (flaggedIndex !== -1 && insertedIds[flaggedIndex]) {
      const [[existingFlag]] = await connection.query(
        'SELECT service_record_id FROM service_record WHERE official_employment_id = ? AND is_original_appointment = 1 AND voided_at IS NULL LIMIT 1',
        [employment.official_employment_id]
      );
      if (existingFlag) {
        await connection.rollback();
        log.warn('add_previous_records_duplicate_original', {
          employeeId: req.params.id,
          existingFlagRecordId: existingFlag.service_record_id,
        });
        return res.status(409).json({
          error: 'This employee already has an Original Appointment. Edit the flagged record and move the flag there instead.',
        });
      }
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?',
        [insertedIds[flaggedIndex]]
      );
    }

    // A newly added historical row can become the effective current record;
    // use the same reconciliation as promotions/voids before committing.
    await reconcileOfficialEmploymentFromServiceRecords(connection, employment.official_employment_id);

    await connection.commit();
    publish('employee.updated', { id: req.params.id });
    log.info('add_previous_records_ok', {
      employeeId: req.params.id,
      recordsInserted: insertedIds.length,
      serviceRecordIds: insertedIds,
      closedOpenRecords: Boolean(batchHasDates),
    });
    res.status(201).json({ message: 'Previous service records added successfully', serviceRecordIds: insertedIds });
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    log.error('add_previous_records_failed', {
      employeeId: req.params.id,
      error: formatError(err),
    });
    reconciliationConflict(res, err) ||
      res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — END-OF-SERVICE (SEPARATION) DETAILS
// =========================================================================

// GET — the employee's saved end-of-service details (or null when the
// employee is still actively employed).
exports.getServiceRecordSeparation = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT srs.separation_date, srs.separation_reason
       FROM service_record_separation srs
       JOIN official_employment oe ON oe.official_employment_id = srs.official_employment_id
       WHERE oe.personnel_id = ?
       LIMIT 1`,
      [req.params.id]
    );
    res.json({ separation: rows[0] || null });
  } catch (err) {
    log.error('get_service_record_separation_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// DELETE — discard saved separation details (documented removal; the row is
// small structured data and can simply be re-entered, unlike the
// append-only service history itself).
exports.removeServiceRecordSeparation = async (req, res) => {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    if (await rejectActiveSuspension(res, req.params.id, connection)) return;
    await connection.beginTransaction();
    transactionStarted = true;

    const [result] = await connection.query(
      `DELETE srs FROM service_record_separation srs
       JOIN official_employment oe ON oe.official_employment_id = srs.official_employment_id
       WHERE oe.personnel_id = ?`,
      [req.params.id]
    );

    await connection.commit();
    transactionStarted = false;
    log.info('remove_service_record_separation', {
      employeeId: req.params.id,
      removed: result.affectedRows,
    });
    res.json({ message: 'Separation details removed' });
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    log.error('remove_service_record_separation_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// SERVICE RECORD — CORRECTION / VOID SUPPORT
// =========================================================================

// Fields captured in the before/after JSON of service_record_audit.
const SERVICE_RECORD_AUDIT_FIELDS = [
  'date_from', 'date_to', 'designation', 'employment_status_id', 'salary',
  'station_name', 'leave_without_pay', 'separation_date', 'separation_cause',
  'is_original_appointment',
];

function pickServiceRecordValues(row) {
  const values = {};
  for (const field of SERVICE_RECORD_AUDIT_FIELDS) values[field] = row?.[field] ?? null;
  return values;
}

function normalizeServiceRecordPayload(body) {
  return {
    date_from: body.date_from || null,
    date_to: body.date_to || null,
    designation: String(body.designation ?? '').trim() || null,
    employment_status_id: body.employment_status_id || null,
    salary: nullableSalary(body.salary),
    station_name: (body.station ?? body.place_name)?.toString().trim() || null,
    leave_without_pay: body.leave_without_pay || 'None',
    separation_date: body.separation_date || null,
    separation_cause: body.separation_cause || null,
  };
}

async function writeServiceRecordAudit(connection, {
  serviceRecordId, personnelId, action, oldValues, newValues, reason, actor,
}) {
  await connection.query(
    `INSERT INTO service_record_audit
       (service_record_id, personnel_id, action, old_values, new_values, reason, performed_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      serviceRecordId,
      personnelId,
      action,
      JSON.stringify(oldValues ?? null),
      JSON.stringify(newValues ?? null),
      reason,
      actor,
    ]
  );
}

// A correction may not make two active entries cover the same period. Legacy
// rows are only checked when the dates themselves change, so editing a
// designation does not fail on pre-existing overlaps.
async function findOverlappingServiceRecord(connection, officialEmploymentId, serviceRecordId, dateFrom, dateTo) {
  if (!dateFrom && !dateTo) return null;

  const [rows] = await connection.query(
    `SELECT service_record_id,
            DATE_FORMAT(date_from, '%Y-%m-%d') AS date_from,
            DATE_FORMAT(date_to, '%Y-%m-%d') AS date_to
     FROM service_record
     WHERE official_employment_id = ? AND service_record_id <> ? AND voided_at IS NULL`,
    [officialEmploymentId, serviceRecordId]
  );

  const asStart = (value) => (value ? String(value).slice(0, 10) : '0000-00-00');
  const asEnd = (value) => (value ? String(value).slice(0, 10) : '9999-12-31');
  const newStart = asStart(dateFrom);
  const newEnd = asEnd(dateTo);

  return rows.find((row) => newStart <= asEnd(row.date_to) && asStart(row.date_from) <= newEnd) || null;
}

// The ledger should end with an open ("Present") record. After a void, if no
// active open record remains, promote the latest active record back to Present.
async function reopenLatestServiceRecord(connection, officialEmploymentId) {
  const [[openRow]] = await connection.query(
    `SELECT service_record_id FROM service_record
     WHERE official_employment_id = ? AND voided_at IS NULL AND date_to IS NULL
     ORDER BY date_from DESC, service_record_id DESC
     LIMIT 1`,
    [officialEmploymentId]
  );
  if (openRow) return false;

  const [[latest]] = await connection.query(
    `SELECT service_record_id FROM service_record
     WHERE official_employment_id = ? AND voided_at IS NULL
     ORDER BY date_from DESC, service_record_id DESC
     LIMIT 1`,
    [officialEmploymentId]
  );
  if (!latest) return false;

  await connection.query(
    'UPDATE service_record SET date_to = NULL WHERE service_record_id = ?',
    [latest.service_record_id]
  );
  return true;
}

// Single source of truth for an employee's current employment links after ANY
// service-record mutation. employeeQuery already reads designation, status,
// salary, office/entity and station from the current Service Record; the only
// persisted values the appointment/promotion flow writes are the official
// employment's plantilla item and step. Those must be recalculated from the
// latest VALID effective record, never from MAX(service_record_id) or a voided
// row, so voiding a promotion returns the employee to the record that was
// actually in force before it. Historical rows predate service_record
// .plantilla_id, so when the authoritative record has no explicit link the
// employee's current item is kept instead of guessed from designation text.
async function reconcileOfficialEmploymentFromServiceRecords(connection, officialEmploymentId) {
  const [[employment]] = await connection.query(
    `SELECT official_employment_id, personnel_id, plantilla_id, step
     FROM official_employment WHERE official_employment_id = ? FOR UPDATE`,
    [officialEmploymentId]
  );
  if (!employment) throw new Error(`Official employment ${officialEmploymentId} not found`);

  // Same effective-date choice as currentServiceRecordJoin: a record covering
  // today (open first) wins; otherwise the latest record that has started.
  // Voided rows are excluded, so a voided promotion can never stay current.
  const [currentRows] = await connection.query(
    `SELECT sr.service_record_id, sr.plantilla_id
     FROM service_record sr
     WHERE sr.service_record_id = COALESCE(
       (
         SELECT service_record_id FROM service_record
         WHERE official_employment_id = ? AND voided_at IS NULL
           AND date_from <= CURDATE() AND (date_to IS NULL OR date_to >= CURDATE())
         ORDER BY (date_to IS NULL) DESC, date_from DESC, service_record_id DESC
         LIMIT 1
       ),
       (
         SELECT service_record_id FROM service_record
         WHERE official_employment_id = ? AND voided_at IS NULL
           AND date_from <= CURDATE()
         ORDER BY date_from DESC, service_record_id DESC
         LIMIT 1
       )
     )`,
    [officialEmploymentId, officialEmploymentId]
  );
  const current = currentRows[0] || null;
  if (!current) return { changed: false, officialEmploymentId };

  const plantillaId = current.plantilla_id ?? employment.plantilla_id ?? null;
  if (plantillaId && String(plantillaId) !== String(employment.plantilla_id ?? '')) {
    const [[plantilla]] = await connection.query(
      'SELECT plantilla_id FROM plantilla_information WHERE plantilla_id = ?',
      [plantillaId]
    );
    if (!plantilla) throw new Error('The current Service Record points to a missing plantilla item.');
    const occupant = await findPlantillaOccupant(connection, plantillaId, employment.personnel_id);
    if (occupant) {
      throw new PlantillaConflictError(
        plantillaConflictMessage(occupant, occupant.full_name, 'updated')
      );
    }
  }

  // Derive the step with the exact same expression the profile read uses, so
  // the persisted counter can never contradict what is displayed (when no
  // action is recorded derivedStepSql falls back to the existing oe.step).
  const [[stepRow]] = await connection.query(
    `SELECT ${derivedStepSql}
     FROM service_record sr
     JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
     WHERE sr.service_record_id = ?`,
    [current.service_record_id]
  );
  const nextStep = stepRow?.step ?? employment.step;
  const changed =
    String(plantillaId ?? '') !== String(employment.plantilla_id ?? '') ||
    String(nextStep ?? '') !== String(employment.step ?? '');
  if (changed) {
    await connection.query(
      'UPDATE official_employment SET plantilla_id = ?, step = ? WHERE official_employment_id = ?',
      [plantillaId, nextStep, officialEmploymentId]
    );
  }
  return { changed, officialEmploymentId, plantillaId, step: nextStep, serviceRecordId: current.service_record_id };
}

// =========================================================================
// SERVICE RECORD — UPDATE ONE ENTRY (correction, audited)
// =========================================================================

exports.updateServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    const b = req.body;

    // Under an active suspension, only records dated before the suspension
    // start may be corrected; records on/after it stay locked. The new date
    // must also stay before the suspension start.
    const { getActiveSuspension, isDateInSuspension } = require('../utils/suspensionGuard');
    const activeSuspension = await getActiveSuspension(req.params.id, connection);
    if (activeSuspension) {
      const [[rec]] = await connection.query(
        `SELECT sr.date_from FROM service_record sr
           JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
          WHERE sr.service_record_id = ? AND oe.personnel_id = ?`,
        [req.params.srId, req.params.id]
      );
      if (!rec || isDateInSuspension(rec.date_from, activeSuspension)) {
        await connection.rollback();
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }

    // A service-record entry mirrored from a live suspension is managed by
    // the Suspension module — direct edits would desync the two records.
    const owningSuspensionId = await findOwningSuspension(pool, req.params.srId);
    if (owningSuspensionId) {
      log.warn('update_service_record_suspension_managed', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
        suspensionId: owningSuspensionId,
      });
      return res.status(403).json({
        error: 'This Service Record entry is linked to an existing suspension. To modify or remove this entry, go to Suspension Records and update the corresponding suspension.',
      });
    }

    const reason = String(b.reason ?? '').trim();
    if (reason.length < 5) {
      return res.status(400).json({ error: 'A correction reason is required.' });
    }

    await connection.beginTransaction();

    const [[existing]] = await connection.query(
      `SELECT sr.*
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?
       FOR UPDATE`,
      [req.params.srId, req.params.id]
    );
    if (!existing) {
      await connection.rollback();
      log.warn('update_service_record_not_found', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
      });
      return res.status(404).json({ error: 'Service record entry not found' });
    }
    if (existing.voided_at) {
      await connection.rollback();
      log.warn('update_service_record_voided', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
      });
      return res.status(409).json({ error: 'This Service Record entry has been voided and can no longer be edited.' });
    }

    const values = normalizeServiceRecordPayload(b);
    if (activeSuspension && (isDateInSuspension(values.date_from, activeSuspension) || (values.date_to && isDateInSuspension(values.date_to, activeSuspension)))) {
      await connection.rollback();
      return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
    }
    const datesChanged = String(existing.date_from ?? '').slice(0, 10) !== String(values.date_from ?? '').slice(0, 10)
      || String(existing.date_to ?? '').slice(0, 10) !== String(values.date_to ?? '').slice(0, 10);
    if (datesChanged) {
      const overlap = await findOverlappingServiceRecord(
        connection,
        existing.official_employment_id,
        req.params.srId,
        values.date_from,
        values.date_to
      );
      if (overlap) {
        await connection.rollback();
        log.warn('update_service_record_overlap', {
          employeeId: req.params.id,
          serviceRecordId: req.params.srId,
          conflictingRecordId: overlap.service_record_id,
        });
        return res.status(409).json({
          error: 'These dates overlap another active service record. Correct the dates or add a new entry instead of rewriting history.',
        });
      }
    }

    const [result] = await connection.query(
      `UPDATE service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       SET sr.date_from = ?,
           sr.date_to = ?,
           sr.designation = ?,
           sr.employment_status_id = ?,
           sr.salary = ?,
           sr.station_name = ?,
           sr.leave_without_pay = ?,
           sr.separation_date = ?,
           sr.separation_cause = ?
       WHERE sr.service_record_id = ? AND oe.personnel_id = ? AND sr.voided_at IS NULL`,
      [
        values.date_from,
        values.date_to,
        values.designation,
        values.employment_status_id,
        values.salary,
        values.station_name,
        values.leave_without_pay,
        values.separation_date,
        values.separation_cause,
        req.params.srId,
        req.params.id,
      ]
    );

    if (!result.affectedRows) {
      await connection.rollback();
      log.warn('update_service_record_not_found', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
      });
      return res.status(404).json({ error: 'Service record entry not found' });
    }

    // Explicitly marking this entry as the Original Appointment moves the
    // one-per-employee flag onto it. Clearing is not allowed here (the flag
    // moves by marking a different record instead) so an employee never ends
    // up without an Original Appointment.
    if (b.is_original_appointment) {
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 0 WHERE official_employment_id = ? AND service_record_id <> ? AND voided_at IS NULL',
        [existing.official_employment_id, req.params.srId]
      );
      await connection.query(
        'UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?',
        [req.params.srId]
      );
    }

    const oldValues = pickServiceRecordValues(existing);
    const newValues = { ...values, is_original_appointment: Boolean(b.is_original_appointment) };
    await writeServiceRecordAudit(connection, {
      serviceRecordId: req.params.srId,
      personnelId: req.params.id,
      action: 'corrected',
      oldValues,
      newValues,
      reason,
      actor: resolveAuditActor(req.user),
    });

    // A correction can move the effective dates that decide which row is
    // current, so the persisted employment links are recalculated here too.
    await reconcileOfficialEmploymentFromServiceRecords(connection, existing.official_employment_id);

    await connection.commit();
    publish('employee.updated', { id: req.params.id });
    log.info('update_service_record_ok', {
      employeeId: req.params.id,
      serviceRecordId: req.params.srId,
      originalAppointmentFlag: Boolean(b.is_original_appointment),
      correction: true,
    });
    res.json({ message: 'Service record corrected successfully' });
  } catch (err) {
    await connection.rollback();
    log.error('update_service_record_failed', {
      employeeId: req.params.id,
      serviceRecordId: req.params.srId,
      error: formatError(err),
    });
    reconciliationConflict(res, err) ||
      res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

exports.deleteServiceRecord = async (req, res) => {
  const owningSuspensionId = await findOwningSuspension(pool, req.params.srId);
  if (owningSuspensionId) {
    return res.status(403).json({
      error: 'This Service Record entry is linked to an existing suspension. To modify or remove this entry, go to Suspension Records and update the corresponding suspension.',
    });
  }
  return res.status(405).json({ error: 'Service records cannot be deleted. Void the entry instead.' });
};

// =========================================================================
// SERVICE RECORD — VOID ONE ENTRY (no physical deletion)
// =========================================================================

exports.voidServiceRecord = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (await rejectHistoricalWrite(res, req.params.id, connection)) return;
    const { getActiveSuspension, isDateInSuspension } = require('../utils/suspensionGuard');
    const activeSuspension = await getActiveSuspension(req.params.id, connection);
    if (activeSuspension) {
      const [[rec]] = await connection.query(
        `SELECT sr.date_from FROM service_record sr
           JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
          WHERE sr.service_record_id = ? AND oe.personnel_id = ?`,
        [req.params.srId, req.params.id]
      );
      if (!rec || isDateInSuspension(rec.date_from, activeSuspension)) {
        await connection.rollback();
        return res.status(409).json({ error: 'Action unavailable: This employee is currently under suspension.' });
      }
    }
    const reason = String(req.body?.reason ?? '').trim();
    if (reason.length < 5) {
      return res.status(400).json({ error: 'A void reason is required.' });
    }

    await connection.beginTransaction();

    // Same rule as the update path: a suspension-mirrored entry may only be
    // changed through the Suspension Records workflow.
    const owningSuspensionId = await findOwningSuspension(connection, req.params.srId);
    if (owningSuspensionId) {
      await connection.rollback();
      log.warn('void_service_record_suspension_managed', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
        suspensionId: owningSuspensionId,
      });
      return res.status(403).json({
        error: 'This Service Record entry is linked to an existing suspension. To modify or remove this entry, go to Suspension Records and update the corresponding suspension.',
      });
    }

    // The flagged Original Appointment can never be voided, even when it is
    // the only active row. Employees with legacy data and no flag keep the
    // fallback protection on their earliest row while other rows remain.
    const [[protectedRecord]] = await connection.query(
      `SELECT sr.service_record_id, sr.is_original_appointment,
              (SELECT COUNT(*) FROM service_record sr2
               JOIN official_employment oe2 ON oe2.official_employment_id = sr2.official_employment_id
               WHERE oe2.personnel_id = ? AND sr2.voided_at IS NULL) AS total_records
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE oe.personnel_id = ? AND sr.voided_at IS NULL
       ORDER BY sr.is_original_appointment DESC, sr.date_from ASC, sr.service_record_id ASC
       LIMIT 1`,
      [req.params.id, req.params.id]
    );
    const isOriginalAppointment = Boolean(protectedRecord?.is_original_appointment);
    const isLastRecord = protectedRecord && Number(protectedRecord.total_records) <= 1;
    if (protectedRecord && (isOriginalAppointment || !isLastRecord) && String(protectedRecord.service_record_id) === String(req.params.srId)) {
      await connection.rollback();
      log.warn('void_service_record_protected', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
        isOriginalAppointment,
        totalRecords: protectedRecord.total_records,
      });
      return res.status(400).json({
        error: isOriginalAppointment
          ? ORIGINAL_APPOINTMENT_PROTECTED_ERROR
          : "The earliest service record is protected because the employee has no flagged Original Appointment. Void the other records first.",
      });
    }

    const [[target]] = await connection.query(
      `SELECT sr.*
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?
       FOR UPDATE`,
      [req.params.srId, req.params.id]
    );
    if (!target) {
      await connection.rollback();
      log.warn('void_service_record_not_found', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
      });
      return res.status(404).json({ error: 'Service record entry not found' });
    }
    if (target.voided_at) {
      await connection.rollback();
      log.warn('void_service_record_already_voided', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
      });
      return res.status(409).json({ error: 'This Service Record entry has already been voided.' });
    }
    // Authoritative guard: the locked target decides, so a direct request
    // cannot void an Original Appointment even if legacy data carries more
    // than one flag or the ordering above selected a different row.
    if (target.is_original_appointment) {
      await connection.rollback();
      log.warn('void_service_record_original_appointment', {
        employeeId: req.params.id,
        serviceRecordId: req.params.srId,
      });
      return res.status(400).json({ error: ORIGINAL_APPOINTMENT_PROTECTED_ERROR });
    }

    const actor = resolveAuditActor(req.user);
    const [result] = await connection.query(
      `UPDATE service_record
       SET voided_at = NOW(), voided_by = ?, void_reason = ?, is_original_appointment = 0
       WHERE service_record_id = ? AND voided_at IS NULL`,
      [actor, reason, req.params.srId]
    );
    if (!result.affectedRows) {
      await connection.rollback();
      return res.status(409).json({ error: 'This Service Record entry has already been voided.' });
    }

    // Voiding never creates a replacement Original Appointment: the flag is
    // only moved by the audited correction path, never by a void.
    const reopened = await reopenLatestServiceRecord(connection, target.official_employment_id);

    const newValues = {
      voided_at: new Date().toISOString(),
      voided_by: actor,
      void_reason: reason,
    };
    await writeServiceRecordAudit(connection, {
      serviceRecordId: req.params.srId,
      personnelId: req.params.id,
      action: 'voided',
      oldValues: pickServiceRecordValues(target),
      newValues,
      reason,
      actor,
    });

    // Voiding removes the row from the authoritative history; restore the
    // employment links from whichever valid record is effective now.
    await reconcileOfficialEmploymentFromServiceRecords(connection, target.official_employment_id);

    await connection.commit();
    publish('employee.updated', { id: req.params.id });
    log.info('void_service_record_ok', {
      employeeId: req.params.id,
      serviceRecordId: req.params.srId,
      revertedToPresent: reopened,
    });
    res.json({ message: 'Service record voided successfully', revertedToPresent: reopened });
  } catch (err) {
    await connection.rollback();
    log.error('void_service_record_failed', {
      employeeId: req.params.id,
      serviceRecordId: req.params.srId,
      error: formatError(err),
    });
    reconciliationConflict(res, err) ||
      res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// DASHBOARD STATISTICS
// =========================================================================

// Authoritative promotion source. A service_record is a promotion when it is
// NOT the employee's Original Appointment and its designation differs from the
// employee's previous record; step increments (unchanged designation) are not
// promotions. This mirrors frontend/src/utils/serviceRecord.js
// (getAppointmentSummary) so the dashboard and the employee profile agree.
// NOTE: audit_log is deliberately not a source here — it is a separate,
// independently clearable trail; the service_record ledger is the transaction
// record of truth.
const promotionSource = `
  SELECT
    sr.service_record_id,
    sr.official_employment_id,
    sr.date_from,
    sr.designation,
    sr.separation_cause,
    sr.is_original_appointment,
    LAG(sr.designation) OVER (
      PARTITION BY sr.official_employment_id
      ORDER BY sr.date_from, sr.service_record_id
    ) AS prev_designation,
    ROW_NUMBER() OVER (
      PARTITION BY sr.official_employment_id
      ORDER BY sr.date_from, sr.service_record_id
    ) AS rn
  FROM service_record sr
  WHERE sr.voided_at IS NULL
`;

exports.getDashboardStats = async (req, res) => {
  try {
    // Aggregate statistics + chart data for the dashboard homepage.
    const [
      [[{ totalEmployees }]],
      [[{ officialCount }]],
      [[{ contractCount }]],
      [[{ vacantPlantilla }]],
      [[{ promotions }]],
      [employeeStatus],
      [gender],
      [upcomingBirthdays],
      [recentPromotions],
      [retirementMonitoring],
    ] = await Promise.all([
      // Headline counters.
      pool.query("SELECT COUNT(*) AS totalEmployees FROM personnel WHERE deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL"),
      pool.query(`SELECT COUNT(*) AS officialCount FROM personnel
        WHERE employment_type = 'Official' AND deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL`),
      pool.query(`SELECT COUNT(*) AS contractCount FROM personnel
        WHERE employment_type = 'Contract' AND deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL`),
      // Plantillas not held by any non-deleted official employee.
      pool.query(`SELECT COUNT(*) AS vacantPlantilla FROM plantilla_information
        WHERE plantilla_id NOT IN (
          SELECT oe.plantilla_id
          FROM official_employment oe
          JOIN personnel p ON p.personnel_id = oe.personnel_id
          WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
        )`),
      // Genuine promotions effective this calendar year (designation changed),
      // not every service record. Mirrors the Recent Promotions rule below.
      pool.query(`SELECT COUNT(*) AS promotions
        FROM (${promotionSource}) pr
        JOIN official_employment oe ON oe.official_employment_id = pr.official_employment_id
        JOIN personnel p ON p.personnel_id = oe.personnel_id
        WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
          AND pr.date_from >= DATE_FORMAT(NOW(), '%Y-01-01')
          AND pr.rn > 1
          AND COALESCE(pr.is_original_appointment, 0) = 0
          AND COALESCE(pr.designation, '') <> COALESCE(pr.prev_designation, '')
          AND LOWER(COALESCE(pr.designation, '')) NOT LIKE '%suspension%'
          AND LOWER(COALESCE(pr.separation_cause, '')) NOT LIKE '%suspension%'`),
      // Chart: active employees grouped by their current employment status (Official + Contract).
      pool.query(`
        SELECT COALESCE(status_name, 'Unspecified') AS label, COUNT(*) AS count FROM (
          SELECT p.personnel_id, es.status_name
          FROM personnel p
          LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
          ${currentServiceRecordJoin}
          LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
          WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
            AND p.employment_type = 'Official'

          UNION ALL

          SELECT p.personnel_id, cet.type_name AS status_name
          FROM personnel p
          LEFT JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
          LEFT JOIN contract_employment_types cet ON cet.contract_employment_type_id = ce.contract_employment_type_id
          WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
            AND p.employment_type = 'Contract'
        ) AS combined
        GROUP BY COALESCE(status_name, 'Unspecified')
        ORDER BY count DESC, label
      `),
      // Chart: Employee Population by sex. Scope mirrors getAllEmployees (the
      // Employees page): only personnel holding an official_employment row.
      // Contract personnel have their own page and the COS/JO card, so counting
      // them here made the dashboard disagree with the page it links to.
      pool.query(`
        SELECT COALESCE(NULLIF(p.sex, ''), 'Unspecified') AS label, COUNT(*) AS count
        FROM personnel p
        JOIN official_employment oe ON oe.personnel_id = p.personnel_id
        WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
        GROUP BY COALESCE(NULLIF(p.sex, ''), 'Unspecified')
        ORDER BY count DESC, label
      `),
      // Upcoming birthdays (next 6, wrapping the year) — both Official and Contract.
      pool.query(`
        SELECT
          b.id, b.name, b.position, b.sex,
          DATE_FORMAT(b.date_of_birth, '%M %e') AS date
        FROM (
          SELECT
            p.personnel_id AS id,
            CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS name,
            p.sex,
            COALESCE(pos.position_title, cet.type_name, '—') AS position,
            p.date_of_birth,
            DATE(CONCAT(
              YEAR(CURDATE()), '-',
              LPAD(MONTH(p.date_of_birth), 2, '0'), '-',
              LEAST(
                DAY(p.date_of_birth),
                DAY(LAST_DAY(CONCAT(YEAR(CURDATE()), '-', LPAD(MONTH(p.date_of_birth), 2, '0'), '-01')))
              )
            )) AS this_year_bd
          FROM personnel p
          LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
          LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
          LEFT JOIN positions pos ON pos.position_id = pl.position_id
          LEFT JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
          LEFT JOIN contract_employment_types cet ON cet.contract_employment_type_id = ce.contract_employment_type_id
          WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
            AND p.date_of_birth IS NOT NULL
        ) b
        ORDER BY
          CASE
            WHEN b.this_year_bd >= CURDATE() THEN b.this_year_bd
            ELSE DATE_ADD(b.this_year_bd, INTERVAL 1 YEAR)
          END,
          b.name
        LIMIT 6
      `),
      // Latest 5 genuine promotions for the "Recent Promotions" list.
      // A promotion is a service_record (the authoritative transaction ledger)
      // whose designation differs from the employee's previous record — so the
      // Original Appointment and step increments are never listed, and contract
      // engagements (hires, not promotions) are excluded. audit_log is
      // deliberately NOT a source here: it can be cleared independently.
      pool.query(`
        SELECT
          pr.service_record_id AS id,
          p.first_name,
          p.last_name,
          CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS name,
          p.sex,
          COALESCE(NULLIF(pr.designation, ''), pos.position_title, '—') AS position,
          DATE_FORMAT(pr.date_from, '%M %e, %Y') AS date
        FROM (${promotionSource}) pr
        JOIN official_employment oe ON oe.official_employment_id = pr.official_employment_id
        JOIN personnel p ON p.personnel_id = oe.personnel_id
        LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
        LEFT JOIN positions pos ON pos.position_id = pl.position_id
        WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
          AND pr.rn > 1
          AND COALESCE(pr.is_original_appointment, 0) = 0
          AND COALESCE(pr.designation, '') <> COALESCE(pr.prev_designation, '')
        ORDER BY pr.date_from DESC, name ASC
        LIMIT 5
      `),
      // Retirement Monitoring: active employees aged 60+ (official +
      // contract), with DOB so the client can compute exact age and the
      // date they turn 60 / 65. GROUP BY keeps one row per person even
      // if an official holds multiple employment rows. NULL/invalid DOB
      // and under-60 employees are excluded here.
      pool.query(`
        SELECT
          p.personnel_id AS employee_id,
          p.employment_type,
          CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
          p.date_of_birth,
          COALESCE(NULLIF(MAX(sr.station_name), ''), 'Unassigned') AS place
        FROM personnel p
        LEFT JOIN official_employment oe
          ON oe.personnel_id = p.personnel_id AND p.employment_type = 'Official'
        ${currentServiceRecordJoin}
        WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
          AND p.date_of_birth IS NOT NULL
          AND p.date_of_birth <= DATE_SUB(CURDATE(), INTERVAL 60 YEAR)
        GROUP BY p.personnel_id, p.employment_type, p.first_name, p.middle_name, p.last_name, p.date_of_birth
        ORDER BY p.date_of_birth
      `),
    ]);

    res.json({
      statistics: { totalEmployees, officialCount, contractCount, vacantPlantilla, promotions },
      employeeStatus,
      gender,
      upcomingBirthdays,
      recentPromotions,
      retirementMonitoring,
    });
    log.info('dashboard_stats_ok', {
      totalEmployees,
      officialCount,
      contractCount,
      vacantPlantilla,
      promotions,
      chartBuckets: {
        employeeStatus: employeeStatus.length,
        gender: gender.length,
        upcomingBirthdays: upcomingBirthdays.length,
        recentPromotions: recentPromotions.length,
        retirementMonitoring: retirementMonitoring.length,
      },
    });
  } catch (err) {
    log.error('dashboard_stats_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// RECENT PROMOTIONS (period-filtered)
// =========================================================================

// GET /employees/dashboard/recent-promotions?period=month|year|all
//
// Same promotion rule as the dashboard list above (promotionSource: a service
// record that is not the Original Appointment and whose designation differs
// from the employee's previous record — so step increments, hires and the
// Original Appointment never appear).
//
// Period windows use the effective date (date_from) against the real current
// calendar, computed in SQL at query time — so the month/year rollover needs
// no deploy or cron: any query simply measures against NOW().
//
// Personnel ACTION labels are never promotions even though the designation
// column may differ from the previous record (e.g. legacy rows whose
// designation reads "One (1) month Suspension"). Records collapsing to the
// same employee + effective date + designation are the same promotion, not
// several.
exports.getRecentPromotions = async (req, res) => {
  const period = ['month', 'year', 'all'].includes(req.query.period)
    ? req.query.period
    : 'year';
  // An explicit year narrows the yearly view to that calendar year. It is
  // digits-only, so interpolating it into the date window is safe; without it
  // the window keeps following the real current year.
  const requestedYear = /^\d{4}$/.test(String(req.query.year || ''))
    ? String(req.query.year)
    : null;
  const windowYear = requestedYear === null ? null : Number.parseInt(requestedYear, 10);

  let dateWindowSql = '';
  if (period === 'month') {
    dateWindowSql = `AND pr.date_from >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
       AND pr.date_from < DATE_FORMAT(CURDATE(), '%Y-%m-01') + INTERVAL 1 MONTH`;
  } else if (period === 'year') {
    dateWindowSql = windowYear === null
      ? `AND pr.date_from >= DATE_FORMAT(CURDATE(), '%Y-01-01')
         AND pr.date_from < DATE_FORMAT(CURDATE(), '%Y-01-01') + INTERVAL 1 YEAR`
      : `AND pr.date_from >= '${windowYear}-01-01'
         AND pr.date_from < '${windowYear + 1}-01-01'`;
  }

  try {
    // NULL date_from sorts after every real date automatically in a DESC
    // ORDER BY (MySQL orders NULLs last on DESC), so records with a missing
    // effective date appear at the end instead of masquerading as recent.
    const [promotions] = await pool.query(`
      SELECT
        MIN(pr.service_record_id) AS id,
        CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS name,
        COALESCE(NULLIF(pr.designation, ''), pos.position_title, '—') AS position,
        DATE_FORMAT(pr.date_from, '%M %e, %Y') AS date,
        YEAR(pr.date_from) AS promotion_year
      FROM (${promotionSource}) pr
      JOIN official_employment oe ON oe.official_employment_id = pr.official_employment_id
      JOIN personnel p ON p.personnel_id = oe.personnel_id
      LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
      LEFT JOIN positions pos ON pos.position_id = pl.position_id
      WHERE p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
        AND pr.rn > 1
        AND COALESCE(pr.is_original_appointment, 0) = 0
        AND COALESCE(pr.designation, '') <> COALESCE(pr.prev_designation, '')
        AND LOWER(pr.designation) NOT LIKE '%suspension%'
        AND LOWER(COALESCE(pr.separation_cause, '')) NOT LIKE '%suspension%'
        ${dateWindowSql}
      GROUP BY oe.official_employment_id, pr.date_from, pr.designation
      ORDER BY pr.date_from DESC, name ASC
    `);

    // The year picker is filled from the promotions that actually exist, not
    // from a hardcoded range; an "all" request supplies those years once.
    const years = [
      ...new Set(promotions.map((row) => Number(row.promotion_year)).filter(Number.isFinite)),
    ].sort((a, b) => b - a);
    res.json({ period, year: requestedYear, years, promotions });
    log.info('recent_promotions_ok', { period, year: requestedYear, count: promotions.length });
  } catch (err) {
    log.error('recent_promotions_failed', { period, year: requestedYear, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the employee request. Please try again.' });
  }
};

// =========================================================================
// SUSPENSION RECORDS (personnel_suspension)
//
// DB-backed disciplinary suspensions for the profile's Suspension tab.
// One row per suspension event; the profile shows the latest one
// (by suspension_start, then suspension_id) plus the full history.
// =========================================================================

// Shared SELECT for one employee's suspension history, newest first.
// Dates are formatted in SQL so the API always returns 'YYYY-MM-DD'.
// removed_at is included so the UI can flag soft-removed records; "current
// suspension" consumers (the JSON subqueries below) filter removed rows out.
// `status` (ACTIVE/SERVED/LIFTED) is the canonical lifecycle state; the
// legacy removal_action column is preserved in the DB but no longer read/written.
const suspensionListQuery = `
  SELECT s.suspension_id, s.personnel_id,
    DATE_FORMAT(s.suspension_start, '%Y-%m-%d') AS start_date,
    DATE_FORMAT(s.suspension_end, '%Y-%m-%d') AS end_date,
    s.remarks, s.removed_at, s.status, s.removed_on, s.created_at,
    s.service_record_id, s.mirror_created
  FROM personnel_suspension s
  WHERE s.personnel_id = ?
  ORDER BY s.suspension_start DESC, s.suspension_id DESC`;

// Throws 404-shaped error when the personnel row does not exist so read-only
// historical views can still load separating records.
async function requireEmployeeRow(connection, personnelId) {
  const [rows] = await connection.query(
    `SELECT personnel_id, first_name, middle_name, last_name, suffix_name,
            archived_at, trashed_at, deleted_at
     FROM personnel WHERE personnel_id = ?`,
    [personnelId]
  );
  if (!rows.length) {
    const err = new Error('Employee not found');
    err.status = 404;
    throw err;
  }
  return rows[0];
}

// Archived and trashed records are historical: their profile is read-only
// until the record is restored. Every ordinary write path uses this guard (or
// rejectHistoricalWrite below) so a stale UI can never edit history.
const HISTORICAL_READ_ONLY_MESSAGE =
  'This employee record is archived or in the Trash Bin. Historical records are read-only; restore the record before making changes.';

async function requireActiveEmployee(connection, personnelId) {
  const row = await requireEmployeeRow(connection, personnelId);
  if (row.archived_at || row.trashed_at || row.deleted_at) {
    const err = new Error(HISTORICAL_READ_ONLY_MESSAGE);
    err.status = 409;
    err.code = 'HISTORICAL_RECORD';
    throw err;
  }
  return row;
}

// Returns true (and writes the response) when `employeeId` is historical, so
// a handler can simply `if (await rejectHistoricalWrite(res, id)) return;`.
async function rejectHistoricalWrite(res, employeeId, connection = pool) {
  const row = await requireEmployeeRow(connection, employeeId);
  if (row.archived_at || row.trashed_at || row.deleted_at) {
    res.status(409).json({
      error: HISTORICAL_READ_ONLY_MESSAGE,
      code: 'HISTORICAL_RECORD',
    });
    return true;
  }
  return false;
}


function suspensionEmployeeName(row) {
  return [row.first_name, row.middle_name, row.last_name, row.suffix_name].filter(Boolean).join(' ');
}

// =========================================================================
// SUSPENSION ↦ SERVICE RECORD SYNC
//
// A suspension recorded in the Suspension module is mirrored as a single
// service-record entry, exactly like the handwritten history shows it
// (e.g. 2004-02-11 → 2004-03-11, CEO II, "30 days", "One month suspension",
// immediately followed by the "Reported for duty" entry that resumes duty —
// both stay separate historical rows).
//
// Mapping:
//   From/To        = suspension_start / suspension_end
//   Designation,
//   Status, Salary,
//   Station        = carried over from the service record the suspension
//                    falls inside (the "anchor"): the record whose period
//                    contains suspension_start, else the newest one
//   W/O Pay        = "<n> day(s)" computed from the inclusive date span
//   Date/Cause     = the suspension's remarks (e.g. "One month suspension"),
//                    falling back to "Suspension"
//
// The link is explicit: personnel_suspension.service_record_id mirrors the
// service-record row, and mirror_created marks rows the sync itself created
// (only those may be auto-removed on a hard delete — adopted historical
// entries entered by HR are never touched from this side).
//
// An ONGOING suspension (no end date yet) has no computable W/O-Pay span and
// its entry would sit open-ended in the service ledger, impersonating the
// employee's "Present" record — so no mirror is created until an end date
// exists (suspension updates create it once the end date is known).
//
// The reverse direction needs no stored data: service-history suspension
// entries (Date/Cause or Designation contains "suspens…") are *derived* into
// the Suspension history view (see getSuspensions) and deduplicated against
// linked mirrors, so manually encoded history shows up in the Suspension
// module without creating duplicate suspension rows. Deliberately one-way in the other
// sense: service-record edits never write suspension rows, which is what
// keeps legacy rows like "One month suspension" owned by the history.
// =========================================================================

const SUSPENSION_CAUSE_LIKE = '%suspen%'; // LIKE is case-insensitive under the DB collation

function suspensionDayCount(startDate, endDate) {
  const [sy, sm, sd] = String(startDate).slice(0, 10).split('-').map(Number);
  const [ey, em, ed] = String(endDate).slice(0, 10).split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  const days = Math.round((endMs - startMs) / 86400000) + 1; // inclusive both ends
  return days > 0 ? days : null;
}

function suspensionWithoutPay(startDate, endDate) {
  const days = suspensionDayCount(startDate, endDate);
  return days === null ? null : `${days} day${days === 1 ? '' : 's'}`;
}

function suspensionCauseText(remarks) {
  const trimmed = remarks && String(remarks).trim();
  return trimmed || 'Suspension';
}

// The service record whose period the suspension falls inside (or the newest
// one when no period covers the date): the designation/status/salary/
// station the employee was under when the suspension happened.
async function findSuspensionAnchor(connection, officialEmploymentId, startDate) {
  const [[within]] = await connection.query(
    `SELECT service_record_id, designation, employment_status_id, salary,
            place_of_assignment_id, station_name
     FROM service_record
     WHERE official_employment_id = ? AND voided_at IS NULL
       AND (date_from IS NULL OR date_from <= ?)
       AND (date_to IS NULL OR date_to >= ?)
     ORDER BY date_to IS NULL DESC, date_from DESC, service_record_id DESC
     LIMIT 1`,
    [officialEmploymentId, String(startDate).slice(0, 10), String(startDate).slice(0, 10)]
  );
  if (within) return within;
  const [[newest]] = await connection.query(
    `SELECT service_record_id, designation, employment_status_id, salary,
            place_of_assignment_id, station_name
     FROM service_record
     WHERE official_employment_id = ? AND voided_at IS NULL
     ORDER BY date_to IS NULL DESC, date_from DESC, service_record_id DESC
     LIMIT 1`,
    [officialEmploymentId]
  );
  return newest || null;
}

// Creates or refreshes the service-record mirror for one suspension row.
// `suspension` carries string dates ('YYYY-MM-DD', null end for ongoing) plus
// remarks. Returns the linked service-record id, or null when there is
// nothing to mirror (no service history at all, or an ongoing suspension).
async function syncSuspensionServiceRecord(connection, suspension) {
  const [oeRows] = await connection.query(
    'SELECT official_employment_id FROM official_employment WHERE personnel_id = ? LIMIT 1',
    [suspension.personnel_id]
  );
  const officialEmploymentId = oeRows.length ? oeRows[0].official_employment_id : null;
  if (!officialEmploymentId) return null;

  const endDate = suspension.end_date ? String(suspension.end_date).slice(0, 10) : null;
  const withoutPay = endDate ? suspensionWithoutPay(suspension.start_date, endDate) : null;
  const causeText = suspensionCauseText(suspension.remarks);

  // An ongoing suspension: drop a previously created mirror (its open-ended
  // row would impersonate the "Present" record); adopted historical entries
  // stay untouched — they belong to the history, not to this flow.
  if (!endDate) {
    if (suspension.mirror_created && suspension.service_record_id) {
      const [res] = await connection.query(
        'DELETE FROM service_record WHERE service_record_id = ?',
        [suspension.service_record_id]
      );
      if (res.affectedRows) {
        log.info('suspension_mirror_dropped_ongoing', {
          suspensionId: suspension.suspension_id,
          serviceRecordId: suspension.service_record_id,
        });
      }
      await connection.query(
        'UPDATE personnel_suspension SET service_record_id = NULL, mirror_created = 0 WHERE suspension_id = ?',
        [suspension.suspension_id]
      );
    }
    return null;
  }

  // Refresh an existing mirror row (edit dates / w-o-pay / cause).
  if (suspension.service_record_id) {
    await connection.query(
      `UPDATE service_record
       SET date_from = ?, date_to = ?, leave_without_pay = ?, separation_cause = ?
       WHERE service_record_id = ?`,
      [String(suspension.start_date).slice(0, 10), endDate, withoutPay, causeText, suspension.service_record_id]
    );
    return suspension.service_record_id;
  }

  // Deduplication: a historical suspension entry already covers this event
  // (same start date and a suspension-like cause OR designation text — the
  // legacy rows often carry "One (1) month Suspension" in Designation).
  // Adopt it instead of inserting a second row; its recorded text stays
  // as encoded.
  const [[adoptee]] = await connection.query(
    `SELECT service_record_id FROM service_record
     WHERE official_employment_id = ? AND date_from = ? AND voided_at IS NULL
       AND (separation_cause LIKE ? OR designation LIKE ?)
     LIMIT 1`,
    [officialEmploymentId, String(suspension.start_date).slice(0, 10), SUSPENSION_CAUSE_LIKE, SUSPENSION_CAUSE_LIKE]
  );
  if (adoptee) {
    await connection.query(
      'UPDATE personnel_suspension SET service_record_id = ?, mirror_created = 0 WHERE suspension_id = ?',
      [adoptee.service_record_id, suspension.suspension_id]
    );
    return adoptee.service_record_id;
  }

  // Nothing exists yet: create the mirror from the anchor period.
  const anchor = await findSuspensionAnchor(connection, officialEmploymentId, suspension.start_date);
  if (!anchor) return null;
  const [insert] = await connection.query(
    `INSERT INTO service_record
      (official_employment_id, date_from, date_to, designation, employment_status_id,
       salary, place_of_assignment_id, station_name, leave_without_pay, separation_cause,
       is_original_appointment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      officialEmploymentId,
      String(suspension.start_date).slice(0, 10),
      endDate,
      anchor.designation,
      anchor.employment_status_id,
      anchor.salary,
      anchor.place_of_assignment_id,
      anchor.station_name,
      withoutPay,
      causeText,
    ]
  );
  await connection.query(
    'UPDATE personnel_suspension SET service_record_id = ?, mirror_created = 1 WHERE suspension_id = ?',
    [insert.insertId, suspension.suspension_id]
  );
  log.info('suspension_mirror_created', {
    suspensionId: suspension.suspension_id,
    serviceRecordId: insert.insertId,
  });
  return insert.insertId;
}

// Ownership check for the mirror link: a service-record row that a LIVE
// (non-removed) suspension points at belongs to the Suspension module.
// Returns the owning suspension_id, or null when the row is freely editable.
// The caller has already scoped the row to the employee (personnel_id JOIN),
// so no extra ownership check is needed here.
async function findOwningSuspension(connection, serviceRecordId) {
  const [[row]] = await connection.query(
    `SELECT suspension_id FROM personnel_suspension
     WHERE service_record_id = ? AND removed_at IS NULL
     LIMIT 1`,
    [serviceRecordId]
  );
  return row ? row.suspension_id : null;
}

// Shared live-row SELECT including the mirror link columns.
const suspensionRowSelect = `
  SELECT suspension_id, personnel_id,
    DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
    DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date,
    remarks, removed_at, status, removed_on, created_at,
    service_record_id, mirror_created
  FROM personnel_suspension WHERE suspension_id = ?`;

// GET /employees/:id/suspensions — full history, newest first. Includes
// soft-removed records (removed_at set) so the UI can show them in history.
// Also derives suspension entries that live ONLY in the service history
// (Date/Cause OR Designation contains "suspens…", e.g. the legacy rows whose
// Designation reads "One (1) month Suspension"): they become derived history
// rows (no suspension_id) so the Suspension module reflects them without
// creating duplicate records. Rows already linked as a mirror are excluded
// from the derivation. The remarks prefer the cause text and fall back to
// the designation text; nothing is invented.
exports.getSuspensions = async (req, res) => {
  try {
    // Read-only: archived/trashed records keep their suspension history.
    await requireEmployeeRow(pool, req.params.id);
    const [liveRows] = await pool.query(suspensionListQuery, [req.params.id]);
    const [derivedRows] = await pool.query(
      `SELECT sr.service_record_id,
              DATE_FORMAT(sr.date_from, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(sr.date_to, '%Y-%m-%d') AS end_date,
              NULLIF(TRIM(sr.separation_cause), '') AS cause_text,
              NULLIF(TRIM(sr.designation), '') AS designation_text,
              sr.leave_without_pay
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE oe.personnel_id = ?
         AND sr.voided_at IS NULL
         AND (sr.separation_cause LIKE ? OR sr.designation LIKE ?)
         AND sr.service_record_id NOT IN (
           SELECT service_record_id FROM personnel_suspension WHERE service_record_id IS NOT NULL
         )
       ORDER BY sr.date_from DESC, sr.service_record_id DESC`,
      [req.params.id, SUSPENSION_CAUSE_LIKE, SUSPENSION_CAUSE_LIKE]
    );
    const derived = derivedRows.map((r) => ({
      suspension_id: null,
      personnel_id: Number(req.params.id),
      start_date: r.start_date,
      end_date: r.end_date,
      // Cause text first; Designation text is where legacy suspension entries
      // often encode the event. Neither present means nothing is invented.
      remarks: r.cause_text || r.designation_text || null,
      derived: 1,
      service_record_id: r.service_record_id,
      leave_without_pay: r.leave_without_pay,
      removed_at: null,
      created_at: null,
    }));
    const rows = [...liveRows, ...derived].sort((a, b) => {
      const ta = a.start_date || '';
      const tb = b.start_date || '';
      if (ta !== tb) return ta < tb ? 1 : -1;
      return (Number(b.suspension_id) || 0) - (Number(a.suspension_id) || 0);
    });
    log.info('list_suspensions', {
      employeeId: req.params.id,
      liveRows: liveRows.length,
      derivedRows: derivedRows.length,
    });
    res.json(rows);
  } catch (err) {
    if (err.status === 404 || err.status === 409) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    log.error('list_suspensions_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not load the suspension records. Please try again.' });
  }
};

// POST /employees/:id/suspensions/:suspensionId/remove — soft-remove: stamps
// removed_at instead of deleting, so the record stays in history (shown as
// Served or Lifted) while no longer counting as the employee's current suspension.
//
// The linked service-record mirror is removed in the SAME transaction: that
// entry exists only because of this suspension (the link column is the
// reliable relationship — created or adopted by the sync engine), so leaving
// it behind would keep an invalid suspension visible as an active
// "Suspension" entry with its W/O-Pay span. The suspension row itself (dates,
// remarks), the removal reason, and the mirror details are preserved in the
// audit history. One transaction: a failure leaves both records untouched.
exports.removeSuspension = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireActiveEmployee(connection, req.params.id);
    const reason = req.body && req.body.reason ? String(req.body.reason).trim().slice(0, 255) : '';
    const action = req.body && req.body.action ? String(req.body.action).trim().toUpperCase() : null;
    // The date the administrator actually lifted the suspension (the form's
    // Removal Date) is stored in its own DATE column: `removed_at` is a
    // timestamp, and a timezone conversion could shift the business date.
    const removalDate = req.body && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.removalDate || ''))
      ? String(req.body.removalDate)
      : null;
    await connection.beginTransaction();
    const [beforeRows] = await connection.query(
      `SELECT suspension_id,
         DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
         DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date,
         remarks, service_record_id
       FROM personnel_suspension
       WHERE suspension_id = ? AND personnel_id = ? AND removed_at IS NULL
       FOR UPDATE`,
      [req.params.suspensionId, req.params.id]
    );
    if (!beforeRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Suspension record not found (or already removed)' });
    }
    const removed = beforeRows[0];

    // Drop the mirror entry — identified by the stored link, never by dates
    // or text. Other service-record rows are untouched. If the deleted row
    // happened to be the ledger's open ("Present") row (possible only for an
    // adopted legacy entry), the latest remaining record is promoted back to
    // Present, mirroring voidServiceRecord's backlog rule. An adopted Original
    // Appointment is never dropped: removing a suspension must not destroy the
    // record that establishes the employee's employment history.
    let mirrorRemoved = null;
    if (removed.service_record_id) {
      const [[mirrorRow]] = await connection.query(
        'SELECT official_employment_id, date_to, is_original_appointment FROM service_record WHERE service_record_id = ?',
        [removed.service_record_id]
      );
      if (mirrorRow && !mirrorRow.is_original_appointment) {
        const [mirrorRes] = await connection.query(
          'DELETE FROM service_record WHERE service_record_id = ?',
          [removed.service_record_id]
        );
        if (mirrorRes.affectedRows) {
          mirrorRemoved = removed.service_record_id;
          if (mirrorRow.date_to === null) {
            const [[latest]] = await connection.query(
              `SELECT service_record_id FROM service_record
               WHERE official_employment_id = ?
               ORDER BY date_from DESC, service_record_id DESC
               LIMIT 1`,
              [mirrorRow.official_employment_id]
            );
            if (latest) {
              await connection.query(
                'UPDATE service_record SET date_to = NULL WHERE service_record_id = ?',
                [latest.service_record_id]
              );
            }
          }
        }
      }
    }
    const [updateRes] = await connection.query(
      `UPDATE personnel_suspension
       SET removed_at = NOW(), status = ?,
           removed_on = COALESCE(?, removed_on, CURDATE()),
           service_record_id = NULL
       WHERE suspension_id = ? AND personnel_id = ? AND removed_at IS NULL`,
      [
        // The terminal state is persisted so both tabs read one value: an
        // early lifting is LIFTED, any other close is SERVED.
        action === 'LIFTED' ? 'LIFTED' : 'SERVED',
        removalDate,
        req.params.suspensionId,
        req.params.id,
      ]
    );
    if (!updateRes.affectedRows) {
      // Lost a race with another remove — undo the mirror delete.
      await connection.rollback();
      return res.status(404).json({ error: 'Suspension record not found (or already removed)' });
    }
    await connection.commit();
    publish('employee.updated', { id: req.params.id, recordId: req.params.suspensionId });
    log.info('remove_suspension_ok', {
      employeeId: req.params.id,
      suspensionId: req.params.suspensionId,
      mirrorRemoved,
      reasonRecorded: Boolean(reason),
    });
    res.json({ message: 'Suspension removed successfully (kept in history)' });
    const mirrorNote = mirrorRemoved ? ' | service record entry removed' : '';
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: suspensionEmployeeName(employee),
      action: 'removed suspension record',
      category: MODULES.employee,
      oldValue: `${removed.start_date} → ${removed.end_date || 'ongoing'}${removed.remarks ? ` (${removed.remarks})` : ''}${mirrorNote}`,
      newValue: reason ? `Removal reason: ${reason}` : null,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback();
    if (err.status === 404 || err.status === 409) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    log.error('remove_suspension_failed', { employeeId: req.params.id, error: formatError(err) });
    if (!res.headersSent) res.status(500).json({ error: 'Could not remove the suspension record. Please try again.' });
  } finally {
    connection.release();
  }
};

// POST /employees/:id/suspensions — add one suspension record. The audit-log
// write mirrors here too: the Service Records get a suspension entry in the
// project's record format (dates + designation/status/salary/station carried
// from the applicable record, W/O Pay = day span, Date/Cause = remarks).
// All DB work happens in one transaction; the audit log is fire-and-forget.
exports.createSuspension = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const idempotencyKey = req.body && req.body.idempotencyKey ? String(req.body.idempotencyKey) : null;
    const idempotencyId = idempotencyKey ? `${req.params.id}:${idempotencyKey}` : null;
    const idempotencyEntry = idempotencyId ? suspensionIdempotencyCache.get(idempotencyId) : null;
    if (idempotencyEntry) {
      return res.status(201).json(idempotencyEntry.response);
    }

    const employee = await requireActiveEmployee(connection, req.params.id);
    const b = req.body;
    await connection.beginTransaction();
    const [result] = await connection.query(
      'INSERT INTO personnel_suspension (personnel_id, suspension_start, suspension_end, remarks, status) VALUES (?, ?, ?, ?, ?)',
      [req.params.id, b.suspension_start, b.suspension_end || null, b.remarks || null, 'ACTIVE']
    );
    await syncSuspensionServiceRecord(connection, {
      suspension_id: result.insertId,
      personnel_id: Number(req.params.id),
      start_date: b.suspension_start,
      end_date: b.suspension_end || null,
      remarks: b.remarks || null,
      service_record_id: null,
      mirror_created: 0,
    });
    await connection.commit();
    const [rows] = await connection.query(suspensionRowSelect, [result.insertId]);
    const created = rows[0] || null;
    const response = { message: 'Suspension added successfully', suspension: created };
    if (idempotencyId) suspensionIdempotencyCache.set(idempotencyId, { response });
    publish('employee.updated', { id: req.params.id, recordId: result.insertId });
    log.info('create_suspension_ok', { employeeId: req.params.id, suspensionId: result.insertId });
    res.status(201).json(response);
    // Fire-and-forget: the audit insert must not delay the response. It
    // resolves (never rejects) on its own via logEmployeeEvent's internal catch.
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: suspensionEmployeeName(employee),
      action: 'added suspension record',
      category: MODULES.employee,
      newValue: created ? `${created.start_date} → ${created.end_date || 'ongoing'}` : null,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback();
    if (err.status === 404 || err.status === 409) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    log.error('create_suspension_failed', { employeeId: req.params.id, error: formatError(err) });
    if (!res.headersSent) res.status(500).json({ error: 'Could not add the suspension record. Please try again.' });
  } finally {
    connection.release();
  }
};

// PUT /employees/:id/suspensions/:suspensionId — update one record. The
// linked service-record mirror is updated in the same transaction instead of
// inserting another entry.
exports.updateSuspension = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireActiveEmployee(connection, req.params.id);
    const b = req.body;
    await connection.beginTransaction();
    const [beforeRows] = await connection.query(
      `SELECT suspension_id, personnel_id, service_record_id, mirror_created,
         DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
         DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date, remarks,
         status, removed_at
       FROM personnel_suspension
       WHERE suspension_id = ? AND personnel_id = ?
         AND (removed_at IS NULL OR status = 'SERVED')
       FOR UPDATE`,
      [req.params.suspensionId, req.params.id]
    );
    if (!beforeRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Suspension record not found' });
    }
    const before = beforeRows[0];
    const philippineToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    const newEnd = b.suspension_end ? String(b.suspension_end).slice(0, 10) : null;
    const stillServed = newEnd && newEnd < philippineToday;
    await connection.query(
      `UPDATE personnel_suspension
       SET suspension_start = ?,
           suspension_end = ?,
           remarks = ?,
           status = ?,
           removed_on = ?,
           removed_at = ?
       WHERE suspension_id = ? AND personnel_id = ?
         AND (removed_at IS NULL OR status = 'SERVED')`,
      [
        b.suspension_start,
        b.suspension_end || null,
        b.remarks || null,
        stillServed ? 'SERVED' : 'ACTIVE',
        stillServed ? newEnd : null,
        stillServed ? (before.removed_at || null) : null,
        req.params.suspensionId,
        req.params.id,
      ]
    );
    await syncSuspensionServiceRecord(connection, {
      suspension_id: before.suspension_id,
      personnel_id: before.personnel_id,
      start_date: b.suspension_start,
      end_date: b.suspension_end || null,
      remarks: b.remarks || null,
      service_record_id: before.service_record_id,
      mirror_created: before.mirror_created,
    });
    await connection.commit();
    const [rows] = await connection.query(suspensionRowSelect, [before.suspension_id]);
    const updated = rows[0] || null;
    publish('employee.updated', { id: req.params.id, recordId: before.suspension_id });
    log.info('update_suspension_ok', { employeeId: req.params.id, suspensionId: before.suspension_id });
    res.json({ message: 'Suspension updated successfully', suspension: updated });
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: suspensionEmployeeName(employee),
      action: 'updated suspension record',
      category: MODULES.employee,
      // Original values preserved so the audit history shows what changed.
      oldValue: `${before.start_date} → ${before.end_date || 'ongoing'}${before.remarks ? ` (${before.remarks})` : ''}`,
      newValue: updated ? `${updated.start_date} → ${updated.end_date || 'ongoing'}${updated.remarks ? ` (${updated.remarks})` : ''}` : null,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback();
    if (err.status === 404 || err.status === 409) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    log.error('update_suspension_failed', { employeeId: req.params.id, error: formatError(err) });
    if (!res.headersSent) res.status(500).json({ error: 'Could not update the suspension record. Please try again.' });
  } finally {
    connection.release();
  }
};

// DELETE /employees/:id/suspensions/:suspensionId — permanently remove one
// ALREADY-REMOVED history record. Live suspensions must go through the
// soft-remove route so the event stays in history; this route is only for
// cleaning up history rows. The soft-remove already unlinked/deleted any
// service-record mirror, so no ledger row is touched here. One transaction.
exports.deleteSuspension = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireActiveEmployee(connection, req.params.id);
    await connection.beginTransaction();
    const [beforeRows] = await connection.query(
      `SELECT suspension_id,
         DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
         DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date,
         service_record_id, mirror_created
       FROM personnel_suspension
       WHERE suspension_id = ? AND personnel_id = ? AND removed_at IS NOT NULL`,
      [req.params.suspensionId, req.params.id]
    );
    if (!beforeRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Removed suspension history record not found' });
    }
    const removed = beforeRows[0];
    if (removed.mirror_created && removed.service_record_id) {
      await connection.query(
        'DELETE FROM service_record WHERE service_record_id = ?',
        [removed.service_record_id]
      );
    }
    await connection.query(
      'DELETE FROM personnel_suspension WHERE suspension_id = ? AND personnel_id = ?',
      [req.params.suspensionId, req.params.id]
    );
    await connection.commit();
    publish('employee.updated', { id: req.params.id, recordId: req.params.suspensionId });
    log.info('delete_suspension_ok', { employeeId: req.params.id, suspensionId: req.params.suspensionId });
    res.json({ message: 'Suspension removed successfully' });
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: suspensionEmployeeName(employee),
      action: 'permanently deleted suspension history record',
      category: MODULES.employee,
      oldValue: `${removed.start_date} → ${removed.end_date || 'ongoing'}`,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback();
    if (err.status === 404 || err.status === 409) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    log.error('delete_suspension_failed', { employeeId: req.params.id, error: formatError(err) });
    if (!res.headersSent) res.status(500).json({ error: 'Could not delete the suspension record. Please try again.' });
  } finally {
    connection.release();
  }
};

// DELETE /employees/:id/suspensions/derived/:serviceRecordId — remove the
// suspension marker from a Service-Record-derived suspension row. The
// underlying appointment row is preserved (only its separation cause is
// cleared) so salary/appointment history is not lost. The row must not be
// linked to a live personnel_suspension.
exports.clearDerivedSuspension = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employee = await requireActiveEmployee(connection, req.params.id);
    await connection.beginTransaction();
    const [[row]] = await connection.query(
      `SELECT sr.service_record_id, sr.separation_cause, sr.designation
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE sr.service_record_id = ? AND oe.personnel_id = ?
         AND sr.voided_at IS NULL
       FOR UPDATE`,
      [req.params.serviceRecordId, req.params.id]
    );
    if (!row) {
      await connection.rollback();
      return res.status(404).json({ error: 'Service record not found' });
    }
    const [[linked]] = await connection.query(
      `SELECT suspension_id FROM personnel_suspension WHERE service_record_id = ? LIMIT 1`,
      [req.params.serviceRecordId]
    );
    if (linked) {
      await connection.rollback();
      return res.status(409).json({ error: 'This row is managed by a suspension record; edit it there.' });
    }
    const isSuspensionLike =
      /suspen/i.test(String(row.separation_cause || '')) ||
      /suspen/i.test(String(row.designation || ''));
    if (!isSuspensionLike) {
      await connection.rollback();
      return res.status(409).json({ error: 'This service record is not a suspension entry.' });
    }
    await connection.query(
      `UPDATE service_record SET separation_cause = NULL WHERE service_record_id = ?`,
      [req.params.serviceRecordId]
    );
    await connection.commit();
    publish('employee.updated', { id: req.params.id, recordId: req.params.serviceRecordId });
    log.info('clear_derived_suspension_ok', { employeeId: req.params.id, serviceRecordId: req.params.serviceRecordId });
    res.json({ message: 'Suspension entry removed from the service record.' });
    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: suspensionEmployeeName(employee),
      action: 'removed suspension marker from service record',
      category: MODULES.employee,
      oldValue: row.separation_cause || row.designation || null,
      newValue: null,
      actor: resolveAuditActor(req.user),
    });
  } catch (err) {
    await connection.rollback();
    if (err.status === 404 || err.status === 409) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    log.error('clear_derived_suspension_failed', { employeeId: req.params.id, error: formatError(err) });
    if (!res.headersSent) res.status(500).json({ error: 'Could not remove the suspension entry. Please try again.' });
  } finally {
    connection.release();
  }
};
