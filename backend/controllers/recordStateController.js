const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { MODULES, shortName, logEmployeeEvent, logSystemEvent } = require('../utils/auditLogger');
const {
  contractQuery,
  currentServiceRecordJoin,
  readListParam,
} = require('./employeeController');
const { LATEST_CSR_JOIN } = require('../utils/contractServiceRecord');
const { findPlantillaOccupant, plantillaConflictMessage } = require('../utils/plantillaGuard');
const { archivePersonnelRecord } = require('../utils/personnelArchive');
const { resolveAuditActor } = require('../utils/auditActor');
const { rejectActiveSuspension } = require('../utils/suspensionGuard');
const { attachTags } = require('../utils/personnelTags');

const { parsePagination } = require('../utils/pagination');
const { publish } = require('../utils/realtime');

const log = createLogger('records');

// The employee SELECT used everywhere in this controller. Mirrors the shared
// employeeQuery shape from employeeController plus the three state columns.
const employeeSelect = `
  SELECT p.personnel_id AS employee_id,
    p.first_name, p.middle_name, p.last_name, p.sex, p.date_of_birth,
    p.civil_status AS civil_status_code, p.citizenship AS citizenship_code,
    p.tin_number AS tin, p.employment_type,
    p.deleted_at, p.archived_at, p.trashed_at,
    CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
    oe.official_employment_id, oe.step,
    pl.plantilla_id, pl.item_number, pl.plantilla_year, pl.salary_grade,
    pos.position_id, pos.position_code, pos.position_title,
    ou.operating_unit_id, ou.operating_unit_name,
    pa.place_assignment_id AS place_id, pa.place_name,
    es.status_name AS employment_status_name,
    sr.salary AS latest_salary, sr.date_from AS latest_date_from,
    ci.email_address, ci.mobile_number, ci.address AS residential_address,
    (
      SELECT COUNT(*)
      FROM official_employment occ_oe
      JOIN personnel occ ON occ.personnel_id = occ_oe.personnel_id
      WHERE occ_oe.plantilla_id = pl.plantilla_id
        AND occ.personnel_id <> p.personnel_id
        AND occ.deleted_at IS NULL AND occ.archived_at IS NULL AND occ.trashed_at IS NULL
    ) AS plantilla_occupant_count,
    (
      SELECT CONCAT_WS(' ', occ.first_name, NULLIF(occ.middle_name, ''), occ.last_name, NULLIF(occ.suffix_name, ''))
      FROM official_employment occ_oe
      JOIN personnel occ ON occ.personnel_id = occ_oe.personnel_id
      WHERE occ_oe.plantilla_id = pl.plantilla_id
        AND occ.personnel_id <> p.personnel_id
        AND occ.deleted_at IS NULL AND occ.archived_at IS NULL AND occ.trashed_at IS NULL
      ORDER BY occ.last_name, occ.first_name
      LIMIT 1
    ) AS plantilla_occupant_name
  FROM personnel p
  LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
  LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
  LEFT JOIN positions pos ON pos.position_id = pl.position_id
  LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
  LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
  ${currentServiceRecordJoin}
  LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
  LEFT JOIN contact_information ci ON ci.personnel_id = p.personnel_id`;

// ── Paged lists: search and order in SQL ──────────────────────────────────
// The Archive and Trash Bin lists are paged (`parsePagination`), so their
// search box and column sort have to run in the database — filtering or
// ordering only the rows already downloaded silently ignores later pages.
const STATE_NAME_SQL =
  "CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, ''))";
const STATE_LISTED_NAME_SQL =
  "CONCAT_WS(', ', p.last_name, CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), NULLIF(p.suffix_name, '')))";
const STATE_ITEM_NUMBER_SQL =
  "CONCAT_WS('-', pos.position_code, pl.item_number, pl.plantilla_year)";

// Fields each list searches. The Archive employee list also matched the
// employment status column; the Trash Bin list never did.
const STATE_SEARCH_FIELDS = {
  'employee-archived': [
    STATE_NAME_SQL,
    STATE_LISTED_NAME_SQL,
    STATE_ITEM_NUMBER_SQL,
    'pos.position_title',
    'es.status_name',
  ],
  'employee-trash': [
    STATE_NAME_SQL,
    STATE_LISTED_NAME_SQL,
    STATE_ITEM_NUMBER_SQL,
    'pos.position_title',
  ],
  // contractQuery exposes `cinf.position`, not a position_title column.
  contract: [STATE_NAME_SQL, STATE_LISTED_NAME_SQL],
};

function stateSearchClause(query, scope) {
  const term = typeof query?.q === 'string' ? query.q.trim().slice(0, 100) : '';
  if (!term) return { clause: '', params: [] };

  // `%` and `_` are data here, not wildcards.
  const like = `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const fields = STATE_SEARCH_FIELDS[scope] || STATE_SEARCH_FIELDS.contract;

  return {
    clause: `AND (${fields.map((field) => `${field} LIKE ?`).join(' OR ')})`,
    params: fields.map(() => like),
  };
}

// ── Advanced filters for the Archive lists ────────────────────────────────
// Same idea as employeeFilterClause on the active lists: each facet becomes a
// bound-parameter predicate applied to the page query AND its COUNT, so
// `total` describes the filtered set (the lists are paginated).
const ARCHIVED_BUCKET_SQL = {
  this_week: `YEARWEEK(p.archived_at, 3) = YEARWEEK(CURDATE(), 3)`,
  last_week: `YEARWEEK(p.archived_at, 3) = YEARWEEK(CURDATE() - INTERVAL 1 WEEK, 3)`,
  this_month: `DATE_FORMAT(p.archived_at, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')`,
  last_month: `DATE_FORMAT(p.archived_at, '%Y-%m') = DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m')`,
  this_year: `YEAR(p.archived_at) = YEAR(CURDATE())`,
  last_year: `YEAR(p.archived_at) = YEAR(CURDATE()) - 1`,
};

function stateFilterClause(query, scope) {
  const clauses = [];
  const params = [];

  const inList = (column, values) => {
    if (!values.length) return;
    clauses.push(`${column} IN (${values.map(() => '?').join(', ')})`);
    params.push(...values);
  };

  if (scope === 'employee') {
    inList('ou.operating_unit_name', readListParam(query?.operatingUnit));
    inList('pa.place_name', readListParam(query?.placeOfAssignment));
  } else {
    inList('cet.type_name', readListParam(query?.contractType, { max: 10, maxLength: 60 }));
  }

  inList('p.sex', readListParam(query?.sex, { max: 10, maxLength: 40 }));
  inList('p.civil_status', readListParam(query?.civilStatus, { max: 20, maxLength: 40 }));

  const buckets = readListParam(query?.archivedDate).filter(
    (value) => ARCHIVED_BUCKET_SQL[value]
  );
  if (buckets.length) {
    clauses.push(
      `(${buckets.map((bucket) => `(${ARCHIVED_BUCKET_SQL[bucket]})`).join(' OR ')})`
    );
  }

  return {
    clause: clauses.length ? `AND ${clauses.join('\n       AND ')}` : '',
    params,
  };
}

// Whitelisted sort columns per list: the client sends a key, never SQL.
const STATE_LIST_SORT = {
  employee: {
    full_name: ['p.last_name', 'p.first_name', 'p.middle_name'],
    plantilla_item_no: [
      'pos.position_code',
      'CAST(pl.item_number AS UNSIGNED)',
      'pl.item_number',
      'pl.plantilla_year',
    ],
    position_title: ['pos.position_title'],
    operating_unit_name: ['ou.operating_unit_name'],
    place_name: ['pa.place_name'],
    // Same order the page produced from the derived label:
    // occupied → review required → vacant (reversed by `dir=desc`).
    plantilla_status: [
      'CASE WHEN plantilla_occupant_count > 0 THEN 1 WHEN pl.plantilla_id IS NULL THEN 2 ELSE 3 END',
    ],
    archived_at: ['p.archived_at'],
    trashed_at: ['COALESCE(p.trashed_at, p.deleted_at)'],
  },
  contract: {
    full_name: ['p.last_name', 'p.first_name', 'p.middle_name'],
    employment_status_name: ['cet.type_name'],
    engagement_date: ['cur.date_from'],
    separation_date: ['cur.date_to'],
    archived_at: ['p.archived_at'],
    trashed_at: ['COALESCE(p.trashed_at, p.deleted_at)'],
  },
};

// What the Trash Bin lists: a row moved to the bin carries trashed_at (and
// deleted_at, which the trash actions also set), or -- for legacy rows -- only
// the deleted_at soft-delete marker. Archived rows are never in the bin.
// Every trash write, restore guard and list must agree on this one rule;
// requiring deleted_at IS NULL here is what hid every trashed record.
function trashedStateClause(alias = '') {
  const a = alias ? `${alias}.` : '';
  return `(${a}trashed_at IS NOT NULL OR ${a}deleted_at IS NOT NULL) AND ${a}archived_at IS NULL`;
}

// `p.personnel_id` always closes the ordering: LIMIT/OFFSET without a unique
// tiebreaker lets tied rows repeat or vanish between pages.
function stateOrderBy(scope, query, defaultOrder) {
  const key = typeof query?.sort === 'string' ? query.sort.trim() : '';
  const columns = STATE_LIST_SORT[scope]?.[key];
  if (!columns) return `${defaultOrder}, p.personnel_id ASC`;

  const dir = String(query?.dir || '').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  return `ORDER BY ${columns.map((column) => `${column} ${dir}`).join(', ')}, p.personnel_id ASC`;
}

// The Archive (and every "official employees" listing) shows only personnel
// that actually hold an official_employment row — contract workers live on
// their own page even when archived.
function employeeStateListQuery(state, query, limit, offset) {
  const isArchive = state === 'archived';
  const search = stateSearchClause(query, isArchive ? 'employee-archived' : 'employee-trash');
  const filters = stateFilterClause(query, 'employee');
  const stateClause = isArchive
    ? 'p.archived_at IS NOT NULL AND p.trashed_at IS NULL AND p.deleted_at IS NULL'
    : trashedStateClause('p');
  const defaultOrder = isArchive
    ? 'ORDER BY p.archived_at DESC'
    : 'ORDER BY COALESCE(p.trashed_at, p.deleted_at) DESC';

  return pool.query(
    `${employeeSelect}
     WHERE oe.official_employment_id IS NOT NULL
       AND ${stateClause}
       ${search.clause}
       ${filters.clause}
     ${stateOrderBy('employee', query, defaultOrder)}
     LIMIT ? OFFSET ?`,
    [...search.params, ...filters.params, limit, offset]
  );
}

// COUNT over the same scope and search, so `total` describes the matches
// rather than the whole state.
function employeeStateCount(state, query) {
  const isArchive = state === 'archived';
  const search = stateSearchClause(query, isArchive ? 'employee-archived' : 'employee-trash');
  const filters = stateFilterClause(query, 'employee');
  const stateClause = isArchive
    ? 'p.archived_at IS NOT NULL AND p.trashed_at IS NULL AND p.deleted_at IS NULL'
    : trashedStateClause('p');

  return pool.query(
    `SELECT COUNT(*) AS total
     FROM personnel p
     JOIN official_employment oe ON oe.personnel_id = p.personnel_id
     LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
     LEFT JOIN positions pos ON pos.position_id = pl.position_id
     LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
     LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
     ${currentServiceRecordJoin}
     LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
     WHERE ${stateClause}
       ${search.clause}
       ${filters.clause}`,
    [...search.params, ...filters.params]
  );
}

// The audit trail for archive/trash actions names the signed-in account — the
// X-Actor header is client-controlled and never consulted.
function actorOf(req) {
  return resolveAuditActor(req.user);
}

function plantillaNumber(row) {
  if (!row || !row.item_number) return null;
  const parts = [row.position_code, row.item_number, row.plantilla_year].filter(Boolean);
  return parts.length ? parts.join('-') : null;
}

// Previous-assignment status shown in the Archive / Trash Bin lists. Uses the
// same active-occupant rule as the restore guard: archived, trashed and
// deleted personnel never count as occupants.
function plantillaAssignmentStatus(row) {
  if (!row || !row.official_employment_id) {
    return { status: 'not_applicable', label: 'Not Applicable', reason: null };
  }
  if (!row.plantilla_id) {
    return {
      status: 'review_required',
      label: 'Review Required',
      reason: 'No plantilla item is recorded for this official employee.',
    };
  }
  if (Number(row.plantilla_occupant_count) > 0) {
    return { status: 'occupied', label: 'Position Occupied', reason: null };
  }
  return { status: 'vacant', label: 'Position Vacant', reason: null };
}

function withPlantillaStatus(row) {
  const assignment = plantillaAssignmentStatus(row);
  return {
    ...row,
    plantilla_item_no: plantillaNumber(row),
    plantilla_status: assignment.status,
    plantilla_status_label: assignment.label,
    plantilla_status_reason: assignment.reason,
  };
}

// =========================================================================
// GET /employees/state/archived — Archive page (official employees)
// =========================================================================

exports.getArchivedEmployees = async (req, res) => {
  try {
    const { limit, offset } = parsePagination(req.query);
    const [rows] = await employeeStateListQuery('archived', req.query, limit, offset);
    const [[{ total }]] = await employeeStateCount('archived', req.query);
    log.info('list_archived_employees', {
      count: rows.length,
      total,
      limit,
      offset,
      searched: Boolean(req.query?.q),
      sorted: req.query?.sort || null,
    });
    await attachTags(rows, req);
    res.json({
      total,
      limit,
      offset,
      data: rows.map(withPlantillaStatus)
    });
  } catch (err) {
    log.error('list_archived_employees_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

// =========================================================================
// GET /employees/state/trash — Trash Bin page
// =========================================================================

exports.getTrashedEmployees = async (req, res) => {
  try {
    const { limit, offset } = parsePagination(req.query);
    const [rows] = await employeeStateListQuery('trashed', req.query, limit, offset);
    const [[{ total }]] = await employeeStateCount('trashed', req.query);
    log.info('list_trashed_employees', {
      count: rows.length,
      total,
      limit,
      offset,
      searched: Boolean(req.query?.q),
      sorted: req.query?.sort || null,
    });
    await attachTags(rows, req);
    res.json({
      total,
      limit,
      offset,
      data: rows.map(withPlantillaStatus)
    });
  } catch (err) {
    log.error('list_trashed_employees_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

// =========================================================================
// GET /employees/:id/historical — historical profile view
//
// Returns the retained record plus a comparison against current database
// facts. Nothing is invented: a missing plantilla row is reported as
// unavailable, and an occupant count of zero is only called vacant when the
// item itself still exists.
// =========================================================================

// Every audit action that leaves a record in the Archive or the Trash Bin,
// including the automatic jobs; the banner names whoever/whatever wrote it.
const STATE_ACTIONS = {
  archived: [
    'archived employee record',
    'automatically archived due to mandatory retirement',
    'automatically separated expired contract (Did Not Renew)',
  ],
  trashed: ['moved employee to trash bin', 'removed employee record'],
};

// An audit row describes THIS state change only when it was written next to the
// state timestamp (same DB clock, same request/transaction). Matching on the
// action alone credited an older trash event to a newer manual delete.
const STATE_ACTOR_WINDOW_SECONDS = 300;

exports.getEmployeeHistoricalRecord = async (req, res) => {
  try {
    const employeeId = Number(req.params.id);

    const [rows] = await pool.query(
      `SELECT p.personnel_id,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
         p.employment_type, p.archived_at, p.trashed_at, p.deleted_at,
         oe.official_employment_id, oe.plantilla_id, oe.step,
         pl.item_number, pl.plantilla_year, pl.salary_grade,
         pos.position_code, pos.position_title,
         ou.operating_unit_name,
         pa.place_name
       FROM personnel p
       LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
       LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
       LEFT JOIN positions pos ON pos.position_id = pl.position_id
       LEFT JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id
       LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
       WHERE p.personnel_id = ?`,
      [employeeId]
    );
    const record = rows[0];
    if (!record) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const state = record.trashed_at || record.deleted_at
      ? 'trashed'
      : record.archived_at
        ? 'archived'
        : 'active';
    const stateAt = record.trashed_at || record.deleted_at || record.archived_at || null;

    // Who performed the state change — the audit_log row written by whichever
    // path archived/trashed this record. Picked by nearest timestamp so a stale
    // event from an earlier cycle is never shown; null when none matches
    // (never guessed).
    const stateActions = STATE_ACTIONS[state] || [];
    let actor = null;
    let actorAt = null;
    if (stateActions.length && stateAt) {
      const actionPlaceholders = stateActions.map(() => '?').join(', ');
      const [auditRows] = await pool.query(
        `SELECT performed_by, created_at
         FROM audit_log
         WHERE personnel_id = ?
           AND action IN (${actionPlaceholders})
           AND ABS(TIMESTAMPDIFF(SECOND, created_at, ?)) <= ?
         ORDER BY ABS(TIMESTAMPDIFF(SECOND, created_at, ?)) ASC, audit_log_id DESC
         LIMIT 1`,
        [
          employeeId,
          ...stateActions,
          stateAt,
          STATE_ACTOR_WINDOW_SECONDS,
          stateAt,
        ]
      );
      actor = auditRows[0]?.performed_by || null;
      actorAt = auditRows[0]?.created_at || null;
    }

    // The plantilla row is the authoritative current assignment record. Its
    // absence means the historical item can no longer be verified.
    let plantillaExists = false;
    let occupant = null;
    if (record.plantilla_id) {
      const [[plantillaRow]] = await pool.query(
        'SELECT plantilla_id FROM plantilla_information WHERE plantilla_id = ?',
        [record.plantilla_id]
      );
      plantillaExists = Boolean(plantillaRow);

      if (plantillaExists) {
        const [occupants] = await pool.query(
          `SELECT occ.personnel_id,
             CONCAT_WS(' ', occ.first_name, NULLIF(occ.middle_name, ''), occ.last_name, NULLIF(occ.suffix_name, '')) AS full_name
           FROM official_employment occ_oe
           JOIN personnel occ ON occ.personnel_id = occ_oe.personnel_id
           WHERE occ_oe.plantilla_id = ?
             AND occ.personnel_id <> ?
             AND occ.deleted_at IS NULL
             AND occ.archived_at IS NULL AND occ.trashed_at IS NULL
           ORDER BY occ.last_name, occ.first_name
           LIMIT 1`,
          [record.plantilla_id, employeeId]
        );
        occupant = occupants[0] || null;
      }
    }

    const classification =
      record.official_employment_id ? 'Official' : record.employment_type;
    const classificationMismatch =
      Boolean(record.official_employment_id) && record.employment_type !== 'Official';

    let assignment;
    if (!record.official_employment_id) {
      assignment = {
        status: 'not_applicable',
        label: 'Not Applicable',
        reason: 'This personnel classification does not use a plantilla assignment.',
      };
    } else if (!record.plantilla_id) {
      assignment = {
        status: 'review_required',
        label: 'Review Required',
        reason: 'No plantilla item is recorded for this official employee.',
      };
    } else if (!plantillaExists) {
      assignment = {
        status: 'unavailable',
        label: 'No Longer Available',
        reason: 'The former plantilla item is no longer present in the plantilla records.',
      };
    } else if (occupant) {
      assignment = {
        status: 'occupied',
        label: 'Position Occupied',
        reason: `Plantilla item ${plantillaNumber(record) || record.plantilla_id} is currently held by another active official employee.`,
      };
    } else {
      assignment = {
        status: 'vacant',
        label: 'Position Vacant',
        reason: 'No active official employee currently holds this plantilla item.',
      };
    }

    if (classificationMismatch && assignment.status !== 'review_required') {
      assignment = {
        status: 'review_required',
        label: 'Review Required',
        reason: 'The employee is classified as Contract but holds an official plantilla assignment.',
      };
    }

    const unavailable = 'Historical information unavailable.';
    const historicalItem = plantillaExists || !record.plantilla_id
      ? plantillaNumber(record)
      : null;
    const historicalPosition = plantillaExists || !record.plantilla_id
      ? record.position_title
      : null;
    const historicalOffice = plantillaExists || !record.plantilla_id
      ? record.operating_unit_name
      : null;

    const indicator = (value) => (value ? 'unchanged' : 'no_longer_available');

    const comparison = [
      {
        key: 'full_name',
        label: 'Employee Name',
        historical: record.full_name || unavailable,
        current: record.full_name || null,
        indicator: indicator(record.full_name),
      },
      {
        key: 'personnel_no',
        label: 'Personnel Number',
        historical: String(record.personnel_id),
        current: String(record.personnel_id),
        indicator: 'unchanged',
      },
      {
        key: 'classification',
        label: 'Employment Classification',
        historical: classification || unavailable,
        current: classification || null,
        indicator: classificationMismatch ? 'review_required' : indicator(classification),
        note: classificationMismatch
          ? 'Personnel type and assignment relationship disagree.'
          : null,
      },
      {
        key: 'position_title',
        label: 'Previous Position Title',
        historical: historicalPosition || unavailable,
        current: plantillaExists ? record.position_title || null : null,
        indicator: plantillaExists
          ? indicator(historicalPosition)
          : record.plantilla_id
            ? 'no_longer_available'
            : 'review_required',
      },
      {
        key: 'plantilla_item_no',
        label: 'Previous Plantilla Item Number',
        historical: historicalItem || unavailable,
        current: plantillaExists ? plantillaNumber(record) : null,
        indicator: plantillaExists
          ? 'unchanged'
          : record.plantilla_id
            ? 'no_longer_available'
            : 'review_required',
      },
      {
        key: 'office',
        label: 'Previous Office / Department',
        historical: historicalOffice || unavailable,
        current: plantillaExists ? record.operating_unit_name || null : null,
        indicator: plantillaExists
          ? indicator(historicalOffice)
          : record.plantilla_id
            ? 'no_longer_available'
            : 'review_required',
      },
      {
        key: 'state_date',
        label: state === 'trashed' ? 'Date Moved to Trash Bin' : 'Date Archived',
        historical: stateAt,
        current: stateAt,
        indicator: stateAt ? 'unchanged' : 'no_longer_available',
      },
      {
        key: 'plantilla_status',
        label: 'Current Status of Former Plantilla Item',
        historical: historicalItem || unavailable,
        current: assignment.label,
        indicator: assignment.status,
        note: assignment.reason,
      },
      {
        key: 'occupant',
        label: 'Current Occupant of Former Plantilla Item',
        historical: historicalItem || unavailable,
        current: assignment.status === 'not_applicable'
          ? 'Not applicable'
          : assignment.status === 'unavailable' || assignment.status === 'review_required'
            ? unavailable
            : occupant?.full_name || 'No active occupant recorded',
        indicator: assignment.status === 'occupied'
          ? 'occupied'
          : assignment.status === 'vacant'
            ? 'vacant'
            : assignment.status === 'not_applicable'
              ? 'not_applicable'
              : 'review_required',
      },
    ];

    log.info('historical_employee_viewed', { employeeId, state });
    res.json({
      employee_id: record.personnel_id,
      state,
      state_at: stateAt,
      state_actor: actor,
      state_actor_at: actorAt,
      historical: {
        full_name: record.full_name,
        personnel_no: record.personnel_id,
        employment_classification: classification,
        position_title: historicalPosition,
        plantilla_item_no: historicalItem,
        plantilla_id: record.plantilla_id,
        plantilla_available: record.plantilla_id ? plantillaExists : null,
        operating_unit_name: historicalOffice,
        place_name: plantillaExists || !record.plantilla_id ? record.place_name : null,
      },
      plantilla: {
        ...assignment,
        plantilla_id: record.plantilla_id,
        item_number: plantillaNumber(record),
        occupant: occupant
          ? { personnel_id: occupant.personnel_id, full_name: occupant.full_name }
          : null,
      },
      comparison,
      warnings: [
        ...(assignment.status === 'occupied'
          ? [assignment.reason]
          : []),
        ...(assignment.status === 'review_required' ? [assignment.reason] : []),
        ...(assignment.status === 'unavailable' ? [assignment.reason] : []),
      ].filter(Boolean),
    });
  } catch (err) {
    log.error('historical_employee_view_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

// =========================================================================
// POST /employees/:id/archive — Active → Archived (preserves everything)
// =========================================================================

exports.archiveEmployee = async (req, res) => {
  try {
    if (await rejectActiveSuspension(res, req.params.id)) return;

    const archivedRows = await archivePersonnelRecord(pool, req.params.id);
    if (!archivedRows) {
      return res.status(404).json({ error: 'Active employee not found' });
    }

    const [rows] = await pool.query(
      'SELECT first_name, middle_name, last_name, suffix_name FROM personnel WHERE personnel_id = ?',
      [req.params.id]
    );
    const row = rows[0];
    const employeeName = row ? shortName([row.first_name, row.last_name, row.suffix_name].filter(Boolean).join(' ')) : `Employee #${req.params.id}`;

    publish('employee.updated', { id: req.params.id });
    log.info('archive_employee_ok', { employeeId: req.params.id });
    res.json({ message: 'Employee archived successfully' });

    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName,
      action: 'archived employee record',
      category: MODULES.employee,
      oldValue: employeeName,
      newValue: 'Moved to Archive (data preserved)',
      actor: actorOf(req),
    });
  } catch (err) {
    log.error('archive_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

// =========================================================================
// POST /employees/:id/restore — Archived or Trashed → Active
// =========================================================================

exports.restoreEmployee = async (req, res) => {
  const target = String(req.query.from || 'archive').toLowerCase(); // "archive" | "trash"
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // Snapshot the record (and its plantilla assignment) inside the
    // transaction that does the restore.
    const [rows] = await connection.query(
      `SELECT p.personnel_id, p.employment_type,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
         oe.plantilla_id, pl.item_number, pl.plantilla_year,
         pos.position_code, pos.position_title
       FROM personnel p
       LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
       LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
       LEFT JOIN positions pos ON pos.position_id = pl.position_id
       WHERE p.personnel_id = ?
         AND (archived_at IS NOT NULL OR trashed_at IS NOT NULL OR deleted_at IS NOT NULL)`,
      [req.params.id]
    );
    const record = rows[0];
    if (!record) {
      await connection.rollback();
      return res.status(404).json({ error: 'Archived or trashed employee not found' });
    }

    // A record with an official plantilla assignment must be classified as
    // Official. Inconsistent records are held for review instead of being
    // restored on an assumption.
    if (record.plantilla_id && record.employment_type !== 'Official') {
      await connection.rollback();
      log.warn('restore_employee_classification_conflict', {
        employeeId: req.params.id,
        employmentType: record.employment_type,
      });
      return res.status(409).json({
        error:
          'This record holds an official plantilla assignment but is classified as Contract. ' +
          'Resolve the classification inconsistency before restoring it.',
        conflict: {
          plantilla_item: plantillaNumber(record),
          position_title: record.position_title || null,
          occupant_name: null,
          review: true,
        },
      });
    }

    // Plantilla vacancy rule: an official employee with a plantilla item can
    // only come back when no OTHER active official employee holds that item.
    // COS/JO and records without a plantilla assignment skip this check.
    if (record.plantilla_id) {
      const occupant = await findPlantillaOccupant(connection, record.plantilla_id, record.personnel_id);
      if (occupant) {
        await connection.rollback();
        log.warn('restore_employee_plantilla_conflict', {
          employeeId: req.params.id,
          plantillaId: record.plantilla_id,
          occupantId: occupant.personnel_id,
        });
        return res.status(409).json({
          error: plantillaConflictMessage(record, occupant.full_name, 'restored'),
          conflict: {
            plantilla_item: plantillaNumber(record),
            position_title: record.position_title || null,
            occupant_name: occupant.full_name || null,
          },
        });
      }
    }

    await connection.query(
      `UPDATE personnel
       SET archived_at = NULL, trashed_at = NULL, deleted_at = NULL
       WHERE personnel_id = ?
         AND (archived_at IS NOT NULL OR trashed_at IS NOT NULL OR deleted_at IS NOT NULL)`,
      [req.params.id]
    );
    await connection.commit();
    publish('employee.updated', { id: req.params.id });

    const employeeName = record.full_name || `Employee #${req.params.id}`;

    log.info('restore_employee_ok', { employeeId: req.params.id, from: target });
    res.json({ message: 'Employee restored successfully' });

    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName: shortName(employeeName),
      action: target === 'trash' ? 'restored employee from trash' : 'restored employee from archive',
      category: MODULES.employee,
      newValue: shortName(employeeName),
      actor: actorOf(req),
    });
  } catch (err) {
    await connection.rollback();
    log.error('restore_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// POST /employees/state/trash/restore — bulk restore selected trashed employees
// =========================================================================

// Restore loop shared by the trash/archive bulk handlers. Same vacancy rule
// as restoreEmployee: an official employee with a plantilla item restores
// only when no other active official employee holds that item. Conflicting
// records are skipped (never partially restored) and reported to the caller.
async function restoreVictims(connection, victims) {
  const restored = [];
  const skipped = [];
  for (const v of victims) {
    const [rows] = await connection.query(
      `SELECT p.personnel_id, p.employment_type,
              oe.plantilla_id, pl.item_number, pl.plantilla_year,
              pos.position_code, pos.position_title
       FROM personnel p
       LEFT JOIN official_employment oe ON oe.personnel_id = p.personnel_id
       LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
       LEFT JOIN positions pos ON pos.position_id = pl.position_id
       WHERE p.personnel_id = ?`,
      [v.personnel_id]
    );
    const record = rows[0];
    if (record && record.plantilla_id && record.employment_type !== 'Official') {
      skipped.push({
        personnel_id: v.personnel_id,
        full_name: v.full_name,
        reason:
          'This record holds an official plantilla assignment but is classified as Contract. ' +
          'Resolve the classification inconsistency before restoring it.',
        plantilla_item: plantillaNumber(record),
        position_title: record.position_title || null,
        occupant_name: null,
        review: true,
      });
      continue;
    }
    if (record && record.plantilla_id) {
      const occupant = await findPlantillaOccupant(connection, record.plantilla_id, record.personnel_id);
      if (occupant) {
        skipped.push({
          personnel_id: v.personnel_id,
          full_name: v.full_name,
          reason: plantillaConflictMessage(record, occupant.full_name, 'restored'),
          plantilla_item: plantillaNumber(record),
          position_title: record.position_title || null,
          occupant_name: occupant.full_name || null,
        });
        continue;
      }
    }
    await connection.query(
      `UPDATE personnel
       SET archived_at = NULL, trashed_at = NULL, deleted_at = NULL
       WHERE personnel_id = ?`,
      [v.personnel_id]
    );
    restored.push(v);
  }
  return { restored, skipped };
}

exports.restoreTrashBulk = async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  if (!ids.length) {
    return res.status(400).json({ error: 'No employee IDs provided' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const placeholders = ids.map(() => '?').join(',');
    const [victims] = await connection.query(
      `SELECT personnel_id, CONCAT_WS(' ', first_name, NULLIF(last_name, ''), NULLIF(suffix_name, '')) AS full_name
       FROM personnel
       WHERE personnel_id IN (${placeholders})
         AND ${TRASHED_WHERE}`,
      ids
    );

    if (victims.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'No matching trashed employees found' });
    }

    const { restored, skipped } = await restoreVictims(connection, victims);

    // Nothing was restored — the whole selection conflicts. Roll back and let
    // the user see why, instead of a success message.
    if (!restored.length) {
      await connection.rollback();
      log.warn('restore_trash_bulk_all_conflicts', { skipped: skipped.length });
      return res.status(409).json({
        error: skipped.map((s) => s.reason).join('\n'),
        conflicts: skipped,
      });
    }

    await connection.commit();
    log.info('restore_trash_bulk_ok', { restored: restored.length, skipped: skipped.length });

    // Audit each restore
    for (const v of restored) {
      logEmployeeEvent({
        personnelId: v.personnel_id,
        employeeName: shortName(v.full_name),
        action: 'restored employee from trash',
        category: MODULES.employee,
        newValue: shortName(v.full_name),
        actor: actorOf(req),
      });
    }

    res.json({
      message: `Restored ${restored.length} record(s) from the Trash Bin`,
      restored: restored.length,
      skipped,
      ids: restored.map((v) => v.personnel_id),
    });
  } catch (err) {
    await connection.rollback();
    log.error('restore_trash_bulk_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// POST /employees/state/archived/restore — bulk restore selected archived employees
// =========================================================================

exports.restoreArchivedBulk = async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  if (!ids.length) {
    return res.status(400).json({ error: 'No employee IDs provided' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const placeholders = ids.map(() => '?').join(',');
    const [victims] = await connection.query(
      `SELECT personnel_id, CONCAT_WS(' ', first_name, NULLIF(last_name, ''), NULLIF(suffix_name, '')) AS full_name
       FROM personnel
       WHERE personnel_id IN (${placeholders})
         AND archived_at IS NOT NULL
         AND trashed_at IS NULL
         AND deleted_at IS NULL`,
      ids
    );

    if (victims.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'No matching archived employees found' });
    }

    const { restored, skipped } = await restoreVictims(connection, victims);

    // Nothing was restored — the whole selection conflicts. Roll back and let
    // the user see why, instead of a success message.
    if (!restored.length) {
      await connection.rollback();
      log.warn('restore_archived_bulk_all_conflicts', { skipped: skipped.length });
      return res.status(409).json({
        error: skipped.map((s) => s.reason).join('\n'),
        conflicts: skipped,
      });
    }

    await connection.commit();
    log.info('restore_archived_bulk_ok', { restored: restored.length, skipped: skipped.length });

    for (const v of restored) {
      logEmployeeEvent({
        personnelId: v.personnel_id,
        employeeName: shortName(v.full_name),
        action: 'restored employee from archive',
        category: MODULES.employee,
        newValue: shortName(v.full_name),
        actor: actorOf(req),
      });
    }

    res.json({
      message: `Restored ${restored.length} record(s) from the Archive`,
      restored: restored.length,
      skipped,
      ids: restored.map((v) => v.personnel_id),
    });
  } catch (err) {
    await connection.rollback();
    log.error('restore_archived_bulk_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// POST /employees/:id/trash — Active or Archived → Trash Bin
// (soft state change only; nothing is removed from the database)
// =========================================================================

exports.trashEmployee = async (req, res) => {
  try {
    // Two valid sources: an active employee (deleted_at IS NULL) or an archived
    // one being moved on to the bin. COALESCE pins deleted_at on the first pass
    // so the audit trail keeps the original deletion moment.
    const [result] = await pool.query(
      `UPDATE personnel
       SET trashed_at = NOW(), archived_at = NULL, deleted_at = COALESCE(deleted_at, NOW())
       WHERE personnel_id = ?
         AND trashed_at IS NULL
         AND (archived_at IS NOT NULL OR deleted_at IS NULL)`,
      [req.params.id]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Employee not found or already in Trash Bin' });
    }

    const [rows] = await pool.query(
      'SELECT first_name, last_name, suffix_name FROM personnel WHERE personnel_id = ?',
      [req.params.id]
    );
    const row = rows[0];
    const employeeName = row
      ? shortName([row.first_name, row.last_name, row.suffix_name].filter(Boolean).join(' '))
      : `Employee #${req.params.id}`;

    publish('employee.deleted', { id: req.params.id });
    log.info('trash_employee_ok', { employeeId: req.params.id });
    res.json({ message: 'Employee moved to Trash Bin' });

    logEmployeeEvent({
      personnelId: req.params.id,
      employeeName,
      action: 'moved employee to trash bin',
      category: MODULES.employee,
      oldValue: employeeName,
      actor: actorOf(req),
    });
  } catch (err) {
    log.error('trash_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

// =========================================================================
// DELETE /employees/:id/permanent — Trash → gone. Irreversible.
// Removes the employee AND all related rows inside one transaction:
//   service_record → official_employment → contract_service_record (via
//   ON DELETE CASCADE on contract_employment) → contract_employment →
//   contract_information → contact_information → personnel_eligibility →
//   personnel (+ audit_log rows are KEPT for the historical trail).
// =========================================================================

// Shared purge routine: removes one trashed employee AND all related rows
// inside the caller's transaction:
//   service_record → official_employment → contract_service_record (via
//   ON DELETE CASCADE on contract_employment) → contract_employment →
//   contract_information → contact_information → personnel_eligibility →
//   personnel (+ audit_log rows are KEPT for the historical trail).
async function purgeOneEmployee(connection, employeeId) {
  // Grandchildren first (service_record → official_employment).
  await connection.query(
    `DELETE sr FROM service_record sr
     JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
     WHERE oe.personnel_id = ?`,
    [employeeId]
  );
  await connection.query('DELETE FROM official_employment WHERE personnel_id = ?', [employeeId]);
  const [contractRows] = await connection.query(
    'SELECT contract_information_id FROM contract_employment WHERE personnel_id = ?',
    [employeeId]
  );
  await connection.query(
    `DELETE ce FROM contract_employment ce
     JOIN contract_information cf ON cf.contract_information_id = ce.contract_information_id
     WHERE ce.personnel_id = ?`,
    [employeeId]
  );
  if (contractRows.length) {
    const contractIds = contractRows.map((row) => row.contract_information_id);
    const placeholders = contractIds.map(() => '?').join(',');
    await connection.query(
      `DELETE FROM contract_information
       WHERE contract_information_id IN (${placeholders})
         AND contract_information_id NOT IN (SELECT contract_information_id FROM contract_employment)`,
      contractIds
    );
  }
  await connection.query('DELETE FROM contact_information WHERE personnel_id = ?', [employeeId]);
  await connection.query('DELETE FROM personnel_eligibility WHERE personnel_id = ?', [employeeId]);
  // Ledger rows cascade from the account; permanent purge is the only path
  // that intentionally removes leave history (separation/archiving never do).
  await connection.query('DELETE FROM employee_leave_accounts WHERE personnel_id = ?', [employeeId]);
  await connection.query('DELETE FROM personnel WHERE personnel_id = ?', [employeeId]);
}

// The WHERE clause every trashed-employee query shares (no alias — used on
// `personnel` directly). Same rule as trashedStateClause above.
const TRASHED_WHERE = trashedStateClause();

// POST /employees/state/trash/purge-selected — permanently delete selected
// trashed personnel as one transaction. Irreversible.
exports.purgeTrashSelected = async (req, res) => {
  const requestedIds = req.body?.ids;
  if (
    !Array.isArray(requestedIds) ||
    requestedIds.length === 0 ||
    requestedIds.some((id) => {
      if (typeof id === 'number') return !Number.isSafeInteger(id) || id <= 0;
      if (typeof id === 'string') return !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id));
      return true;
    })
  ) {
    return res.status(400).json({ error: 'Valid employee IDs are required' });
  }

  const ids = [...new Set(requestedIds.map(Number))];
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const placeholders = ids.map(() => '?').join(',');
    const [victims] = await connection.query(
      `SELECT personnel_id, CONCAT_WS(' ', first_name, NULLIF(last_name, ''), NULLIF(suffix_name, '')) AS full_name
       FROM personnel
       WHERE personnel_id IN (${placeholders}) AND ${TRASHED_WHERE}
       FOR UPDATE`,
      ids
    );
    const foundIds = new Set(victims.map((victim) => Number(victim.personnel_id)));
    if (ids.some((id) => !foundIds.has(id))) {
      await connection.rollback();
      return res.status(404).json({ error: 'One or more selected records are not in the Trash Bin' });
    }

    for (const victim of victims) {
      await purgeOneEmployee(connection, victim.personnel_id);
    }

    await connection.commit();
    log.info('purge_trash_selected_ok', { purged: victims.length });
    res.json({
      message: `Permanently deleted ${victims.length} selected record(s) from the Trash Bin`,
      purged: victims.length,
      ids: victims.map((victim) => victim.personnel_id),
    });
    logSystemEvent({
      action: 'permanently deleted selected trash records',
      description: `Permanently deleted ${victims.length} selected record(s) and all related records.`,
      actor: actorOf(req),
    });
  } catch (err) {
    await connection.rollback();
    log.error('purge_trash_selected_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

// Shared by the bulk Trash endpoints: move the given personnel ids to the bin.
// Archived rows are eligible too (Archive "Move to Trash" / bulk), and the
// deleted_at COALESCE keeps the first deletion timestamp. Returns only the ids
// actually moved, so callers never report a no-op as success.
async function trashVictims(connection, ids) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await connection.query(
    `SELECT personnel_id FROM personnel
      WHERE personnel_id IN (${placeholders})
        AND trashed_at IS NULL
        AND NOT (deleted_at IS NOT NULL AND archived_at IS NULL)
      FOR UPDATE`,
    ids
  );
  if (!rows.length) return [];
  const found = rows.map((r) => r.personnel_id);
  const foundPlaceholders = found.map(() => '?').join(',');
  await connection.query(
    `UPDATE personnel
     SET trashed_at = NOW(), archived_at = NULL, deleted_at = COALESCE(deleted_at, NOW())
     WHERE personnel_id IN (${foundPlaceholders})`,
    found
  );
  return found;
}

// POST /employees/state/trash �?" bulk move selected records to the Trash Bin.
// Response: { message, trashed, ids }
exports.trashEmployeesBulk = async (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map(Number).filter((id) => Number.isInteger(id) && id > 0)
    : [];
  if (!ids.length) {
    return res.status(400).json({ error: 'No employee IDs provided' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const moved = await trashVictims(connection, ids);
    if (!moved.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'No eligible records to move to Trash Bin' });
    }
    await connection.commit();

    log.info('trash_employees_bulk_ok', { trashed: moved.length });
    res.json({ message: 'Records moved to Trash Bin', trashed: moved.length, ids: moved });

    // Audit after responding, same as the single-record path.
    for (const personnelId of moved) {
      logEmployeeEvent({
        personnelId,
        employeeName: `Employee #${personnelId}`,
        action: 'moved employee to trash bin',
        category: MODULES.employee,
        actor: actorOf(req),
      });
    }
  } catch (err) {
    await connection.rollback();
    log.error('trash_employees_bulk_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

exports.purgeEmployee = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const employeeId = req.params.id;
    await connection.beginTransaction();

    // Only a trashed employee can be purged — never an active/archived one.
    const [rows] = await connection.query(
      `SELECT first_name, last_name, suffix_name FROM personnel
       WHERE personnel_id = ? AND ${TRASHED_WHERE}`,
      [employeeId]
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Trashed employee not found' });
    }
    const row = rows[0];
    const employeeName = shortName(
      [row.first_name, row.last_name, row.suffix_name].filter(Boolean).join(' ')
    );

    await purgeOneEmployee(connection, employeeId);

    await connection.commit();
    publish('employee.deleted', { id: employeeId });
    log.info('purge_employee_ok', { employeeId, removed: 1 });
    res.json({ message: 'Employee permanently deleted' });

    logSystemEvent({
      action: 'permanently deleted employee',
      description: `${employeeName} (ID ${employeeId}) was permanently removed with all related records.`,
      actor: actorOf(req),
    });
  } catch (err) {
    await connection.rollback();
    log.error('purge_employee_failed', { employeeId: req.params.id, error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// TRASH BIN CLEANUP — scope resolution shared by preview and purge.
//
// scope="all"         → every trashed employee
// scope="older_than"  → trashed more than N days ago (body.days, 1..3650)
// scope="before"      → trashed before a date (body.before, YYYY-MM-DD)
// =========================================================================

function trashScopeFilter(body) {
  const scope = String(body?.scope || 'all');

  if (scope === 'older_than') {
    const days = Number(body?.days);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      return { error: 'days must be a whole number between 1 and 3650' };
    }
    return {
      scope,
      // COALESCE handles legacy rows that only carry the old deleted_at.
      where: `COALESCE(trashed_at, deleted_at) < DATE_SUB(NOW(), INTERVAL ? DAY)`,
      params: [days],
      summary: `trashed more than ${days} day(s) ago`,
    };
  }

  if (scope === 'before') {
    const before = String(body?.before || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(before) || Number.isNaN(new Date(`${before}T00:00:00`).getTime())) {
      return { error: 'before must be a valid date in YYYY-MM-DD format' };
    }
    return {
      scope,
      where: `COALESCE(trashed_at, deleted_at) < ?`,
      params: [before],
      summary: `trashed before ${before}`,
    };
  }

  return { scope: 'all', where: '1 = 1', params: [], summary: 'the entire Trash Bin' };
}

// =========================================================================
// POST /employees/state/trash/preview — how many records match a cleanup
// scope. Used by the confirmation dialog so the user sees exactly what a
// cleanup will remove before committing to anything irreversible.
// =========================================================================

exports.previewTrashCleanup = async (req, res) => {
  try {
    const filter = trashScopeFilter(req.body);
    if (filter.error) {
      return res.status(400).json({ error: filter.error });
    }

    const [[{ count }]] = await pool.query(
      `SELECT COUNT(*) AS count FROM personnel WHERE ${TRASHED_WHERE} AND ${filter.where}`,
      filter.params
    );

    const [samples] = await pool.query(
      `SELECT CONCAT_WS(' ', first_name, NULLIF(last_name, ''), NULLIF(suffix_name, '')) AS full_name
       FROM personnel
       WHERE ${TRASHED_WHERE} AND ${filter.where}
       ORDER BY COALESCE(trashed_at, deleted_at) ASC
       LIMIT 5`,
      filter.params
    );

    log.info('trash_cleanup_preview', { scope: filter.scope, count });
    res.json({ count, summary: filter.summary, samples: samples.map((s) => s.full_name) });
  } catch (err) {
    log.error('trash_cleanup_preview_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

// =========================================================================
// POST /employees/state/trash/purge — permanently delete EVERY trashed
// employee matching the scope, in one transaction. Irreversible.
// =========================================================================

exports.purgeTrash = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const filter = trashScopeFilter(req.body);
    if (filter.error) {
      connection.release();
      return res.status(400).json({ error: filter.error });
    }

    await connection.beginTransaction();

    // Snapshot the victims first (for the audit trail), inside the same
    // transaction that deletes them.
    const [victims] = await connection.query(
      `SELECT personnel_id, CONCAT_WS(' ', first_name, NULLIF(last_name, ''), NULLIF(suffix_name, '')) AS full_name
       FROM personnel
       WHERE ${TRASHED_WHERE} AND ${filter.where}`,
      filter.params
    );

    if (victims.length === 0) {
      await connection.rollback();
      return res.status(200).json({ message: 'No matching records in the Trash Bin', purged: 0 });
    }

    for (const victim of victims) {
      await purgeOneEmployee(connection, victim.personnel_id);
    }

    await connection.commit();
    if (victims.length) publish('employee.deleted', { id: victims[0].personnel_id });
    log.info('purge_trash_ok', { scope: filter.scope, purged: victims.length });
    res.json({
      message: `Permanently deleted ${victims.length} record(s) from the Trash Bin`,
      purged: victims.length,
    });

    logSystemEvent({
      action: 'emptied trash bin',
      description: `Permanently deleted ${victims.length} record(s) — ${filter.summary}.`,
      actor: actorOf(req),
    });
  } catch (err) {
    await connection.rollback();
    log.error('purge_trash_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  } finally {
    connection.release();
  }
};

// =========================================================================
// CONTRACT OF SERVICE — ARCHIVE & TRASH LISTS
//
// Contracts are personnel rows with employment_type = 'Contract', so the
// same three state columns drive the Archive and Trash Bin. The lists use
// the contract query (contract_information + contract_employment_types
// joins) shared from employeeController so the columns match the active
// Contract of Service page exactly.
// =========================================================================

function contractStateListQuery(state, query, limit, offset) {
  const isArchive = state === 'archived';
  const search = stateSearchClause(query, 'contract');
  const filters = stateFilterClause(query, 'contract');
  const stateClause = isArchive
    ? 'p.archived_at IS NOT NULL AND p.trashed_at IS NULL AND p.deleted_at IS NULL'
    : trashedStateClause('p');
  const defaultOrder = isArchive
    ? 'ORDER BY p.archived_at DESC'
    : 'ORDER BY COALESCE(p.trashed_at, p.deleted_at) DESC';

  return pool.query(
    `${contractQuery}
     WHERE ce.contract_employment_id IS NOT NULL
       AND ${stateClause}
       ${search.clause}
       ${filters.clause}
     ${stateOrderBy('contract', query, defaultOrder)}
     LIMIT ? OFFSET ?`,
    [...search.params, ...filters.params, limit, offset]
  );
}

function contractStateCount(state, query) {
  const isArchive = state === 'archived';
  const search = stateSearchClause(query, 'contract');
  const filters = stateFilterClause(query, 'contract');
  const stateClause = isArchive
    ? 'p.archived_at IS NOT NULL AND p.trashed_at IS NULL AND p.deleted_at IS NULL'
    : trashedStateClause('p');

  return pool.query(
    `SELECT COUNT(*) AS total
     FROM personnel p
     JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
     ${LATEST_CSR_JOIN}
     LEFT JOIN contract_employment_types cet
       ON cet.contract_employment_type_id = COALESCE(cur.contract_employment_type_id, ce.contract_employment_type_id)
     WHERE ${stateClause}
       ${search.clause}
       ${filters.clause}`,
    [...search.params, ...filters.params]
  );
}

exports.getArchivedContracts = async (req, res) => {
  try {
    const { limit, offset } = parsePagination(req.query);
    const [rows] = await contractStateListQuery('archived', req.query, limit, offset);
    const [[{ total }]] = await contractStateCount('archived', req.query);
    log.info('list_archived_contracts', {
      count: rows.length,
      total,
      limit,
      offset,
      searched: Boolean(req.query?.q),
      sorted: req.query?.sort || null,
    });
    await attachTags(rows, req);
    res.json({
      total,
      limit,
      offset,
      data: rows
    });
  } catch (err) {
    log.error('list_archived_contracts_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};

exports.getTrashedContracts = async (req, res) => {
  try {
    const { limit, offset } = parsePagination(req.query);
    const [rows] = await contractStateListQuery('trashed', req.query, limit, offset);
    const [[{ total }]] = await contractStateCount('trashed', req.query);
    log.info('list_trashed_contracts', {
      count: rows.length,
      total,
      limit,
      offset,
      searched: Boolean(req.query?.q),
      sorted: req.query?.sort || null,
    });
    await attachTags(rows, req);
    res.json({
      total,
      limit,
      offset,
      data: rows
    });
  } catch (err) {
    log.error('list_trashed_contracts_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the record change. Please try again.' });
  }
};
