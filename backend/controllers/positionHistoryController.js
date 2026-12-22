const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { resolveAuditActor } = require('../utils/auditActor');
const { logSystemEvent } = require('../utils/auditLogger');
const {
  analyzeTitle,
  formatPlantillaNumber,
  normalizeItemNumber,
} = require('../utils/positionMatching');

const log = createLogger('position-history');

const MS_PER_DAY = 86400000;

// Shown on the detail page so the page never implies more certainty than the
// data supports. Deliberately short — it is a footnote, not a banner.
const POSITION_HISTORY_LIMITATION =
  'Automatic history uses only service records explicitly linked to this plantilla item. ' +
  'Older service records without a plantilla link are not inferred from position title or station; ' +
  'record those holders manually with “Add Previous Position Holder”.';

// ── DATASET ─────────────────────────────────────────────────────────────────
//
// Three queries build the whole module: plantilla items, their current
// occupants, and every service record of a non-deleted employee. Matching then
// happens in memory, so a 150-item plantilla never triggers one query per item
// (no N+1). Everything is parameterless here; user input is applied as filters
// over the result set, never interpolated into SQL.

const POSITIONS_SQL = `
  SELECT pl.plantilla_id, pl.item_number, pl.plantilla_year, pl.salary_grade,
         pl.position_level_id, pl.organizational_unit_id,
         pl.area_id, pl.area_type_id,
         pos.position_code, pos.position_title,
         ou.unit_code, ou.unit_name,
         opu.operating_unit_name,
         pa.place_name,
         plv.position_level_name,
         ac.area_code_number, ac.area_name,
         atc.area_initial, atc.area_type_name
  FROM plantilla_information pl
  JOIN positions pos ON pos.position_id = pl.position_id
  LEFT JOIN organizational_units ou ON ou.id = pl.organizational_unit_id
  LEFT JOIN operating_unit opu ON opu.operating_unit_id = pl.operating_unit_id
  LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
  LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
  LEFT JOIN area_code ac ON ac.area_id = pl.area_id
  LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
  ORDER BY ou.unit_code, pos.position_title, pl.item_number, pl.plantilla_year
`;

const OCCUPANTS_SQL = `
  SELECT oe.plantilla_id, oe.official_employment_id, oe.personnel_id,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
         p.archived_at, p.trashed_at,
         es.employment_status_id, es.status_name AS employment_status_name
  FROM official_employment oe
  JOIN personnel p ON p.personnel_id = oe.personnel_id
  LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
    AND sr.voided_at IS NULL
    AND sr.service_record_id = (
      SELECT service_record_id
      FROM service_record
      WHERE official_employment_id = oe.official_employment_id
        AND voided_at IS NULL
      ORDER BY (date_to IS NULL) DESC, date_from DESC, service_record_id DESC
      LIMIT 1
    )
  LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
  WHERE p.deleted_at IS NULL
    AND p.trashed_at IS NULL
  ORDER BY p.archived_at IS NULL DESC, oe.plantilla_id, oe.official_employment_id
`;

const SERVICE_RECORDS_SQL = `
  SELECT sr.service_record_id, sr.official_employment_id, oe.personnel_id,
         p.first_name, p.middle_name, p.last_name,
         p.archived_at, p.trashed_at,
         sr.date_from, sr.date_to, sr.designation, sr.salary,
         sr.station_name, sr.separation_date, sr.separation_cause,
         sr.is_original_appointment, sr.employment_status_id,
         sr.plantilla_id,
         es.status_name AS employment_status_name,
         ps.suspension_id
  FROM service_record sr
  JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
  JOIN personnel p ON p.personnel_id = oe.personnel_id
  LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
  LEFT JOIN (
    SELECT service_record_id, MIN(suspension_id) AS suspension_id
    FROM personnel_suspension
    WHERE service_record_id IS NOT NULL AND removed_at IS NULL
    GROUP BY service_record_id
  ) ps ON ps.service_record_id = sr.service_record_id
  WHERE sr.voided_at IS NULL
    AND p.deleted_at IS NULL
  ORDER BY oe.personnel_id, sr.date_from, sr.service_record_id
`;

// Direct plantilla edit uses the raw schema columns and IDs, not the
// history-facing display row. The lookup joins only decorate the form; every
// write is a whitelisted UPDATE of plantilla_information itself.
const POSITION_EDIT_SQL = `
  SELECT pl.plantilla_id, pl.position_id, pl.item_number, pl.plantilla_year,
         pl.salary_grade, pl.ppa_attribution_id, pl.operating_unit_id,
         pl.area_id, pl.area_type_id, pl.place_assignment_id,
         pl.position_level_id, pl.organizational_unit_id,
         pos.position_code, pos.position_title,
         ou.unit_code, ou.unit_name,
         opu.operating_unit_name, pa.place_name, plv.position_level_name,
         ppa.attribute_value AS ppa_name,
         ac.area_code_number, ac.area_name,
         atc.area_initial, atc.area_type_name
  FROM plantilla_information pl
  JOIN positions pos ON pos.position_id = pl.position_id
  LEFT JOIN organizational_units ou ON ou.id = pl.organizational_unit_id
  LEFT JOIN operating_unit opu ON opu.operating_unit_id = pl.operating_unit_id
  LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
  LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
  LEFT JOIN ppa_attribution ppa ON ppa.ppa_attribution_id = pl.ppa_attribution_id
  LEFT JOIN area_code ac ON ac.area_id = pl.area_id
  LEFT JOIN area_type_code atc ON atc.area_type_id = pl.area_type_id
  WHERE pl.plantilla_id = ?
`;

const POSITION_OCCUPANT_SQL = `
  SELECT oe.personnel_id,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
         es.status_name AS employment_status_name
  FROM official_employment oe
  JOIN personnel p ON p.personnel_id = oe.personnel_id
  LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
    AND sr.voided_at IS NULL
    AND sr.service_record_id = (
      SELECT service_record_id
      FROM service_record
      WHERE official_employment_id = oe.official_employment_id
        AND voided_at IS NULL
      ORDER BY (date_to IS NULL) DESC, date_from DESC, service_record_id DESC
      LIMIT 1
    )
  LEFT JOIN employment_statuses es ON es.employment_status_id = sr.employment_status_id
  WHERE oe.plantilla_id = ?
    AND p.deleted_at IS NULL
    AND p.archived_at IS NULL
    AND p.trashed_at IS NULL
  LIMIT 1
`;

// ── DATE HELPERS ────────────────────────────────────────────────────────────
// DATE columns arrive as "YYYY-MM-DD" strings (config/db.js) and are kept that
// way; comparisons use UTC day numbers so no local timezone can shift a day.

function dateOnly(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? match[0] : null;
}

function dayNumber(value) {
  const iso = dateOnly(value);
  if (!iso) return null;
  const [year, month, day] = iso.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function isoFromDayNumber(ms) {
  return ms === null || ms === undefined ? null : new Date(ms).toISOString().slice(0, 10);
}

// A closed service-record row stores WHY it ended in separation_cause. Salary
// tranches (NBC/EO/Step labels) close a row without ending the appointment, so
// they must never be presented as a separation cause.
const NON_SEPARATION_CAUSE = /^\s*(nbc\b|e\.?o\.?\s*\d|step\b|salary\b|sg\b)/i;

function separationCauseLabel(value) {
  const text = String(value ?? '').trim();
  if (!text || NON_SEPARATION_CAUSE.test(text)) return null;
  return text;
}

function employeeName(row) {
  return [row.first_name, row.middle_name, row.last_name, row.suffix_name]
    .filter((part) => part && String(part).trim())
    .join(' ')
    .trim();
}

// ── SERVICE RECORD PERIODS ──────────────────────────────────────────────────

// The appointment type cannot be read from one row: the ledger records moves as
// the separation cause of the appointment that ENDED. Walk back to the action
// that opened this appointment (salary tranche rows in between are ignored), and
// fall back to the Original Appointment flag.
function appointmentTypeFor(records, index) {
  if (records[index]?.is_original_appointment) return 'Original Appointment';

  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (records[cursor].is_original_appointment) return 'Original Appointment';
    const cause = String(records[cursor].separation_cause || '');
    const action = /promotion|transfer|demotion|re-?employment|rehired/i.exec(cause);
    if (!action) continue;
    const word = action[0].toLowerCase();
    if (word.startsWith('promotion')) return 'Promotion';
    if (word.startsWith('transfer')) return 'Transfer';
    if (word.startsWith('demotion')) return 'Demotion';
    return 'Reemployment';
  }
  return null;
}

// One appointment row becomes one period. A missing date_to ends the day before
// the next row starts (the ledger convention used by the Service Record page);
// the last row stays open. Inferred ends are flagged so the UI never presents
// them as stored values.
function toPeriods(records) {
  return records.map((record, index) => {
    const start = dayNumber(record.date_from);
    const storedEnd = dayNumber(record.date_to);
    const nextStart = index + 1 < records.length ? dayNumber(records[index + 1].date_from) : null;
    const end = storedEnd !== null ? storedEnd : nextStart !== null ? nextStart - MS_PER_DAY : null;

    return {
      record,
      start,
      end,
      endIsInferred: storedEnd === null && nextStart !== null,
      appointmentType: appointmentTypeFor(records, index),
    };
  });
}

// Consecutive periods belong to the same stint. "Consecutive" allows the next
// row to start the day after the previous end (salary tranches, step
// increments) but not a real gap — a gap means the employee left the item and
// came back, which is a separate appointment the card lists separately.
function groupStints(periods) {
  const sorted = [...periods].sort((a, b) => {
    const left = a.start === null ? Infinity : a.start;
    const right = b.start === null ? Infinity : b.start;
    return left - right;
  });

  const stints = [];
  let current = [];

  for (const period of sorted) {
    const previous = current[current.length - 1];
    const contiguous =
      previous &&
      (previous.end === null ||
        (period.start !== null && period.start - previous.end <= MS_PER_DAY));

    if (contiguous) {
      current.push(period);
    } else {
      if (current.length) stints.push(current);
      current = [period];
    }
  }
  if (current.length) stints.push(current);
  return stints;
}

function serializePeriod(period) {
  const record = period.record;
  return {
    from: dateOnly(record.date_from),
    to: period.endIsInferred ? null : dateOnly(record.date_to),
    endIsInferred: period.endIsInferred,
    designation: record.designation || null,
    employmentStatus: record.employment_status_name || null,
    appointmentType: period.appointmentType,
    salary: record.salary === null || record.salary === undefined ? null : String(record.salary),
    separationDate: dateOnly(record.separation_date),
    separationCause: separationCauseLabel(record.separation_cause),
  };
}

function buildHolderFromStint({
  personnelId,
  isCurrent,
  confidence,
  matchBasis,
  stint,
}) {
  const first = stint[0] || null;
  const last = stint[stint.length - 1] || null;
  const latestRecord = last?.record || null;

  // A current holder is ongoing by definition (the plantilla assignment is
  // open), so the end is "Present" and no separation cause is shown. For a
  // previous holder the recorded separation wins over the derived period end.
  const separationDate = isCurrent
    ? null
    : dateOnly(latestRecord?.separation_date) ||
      (last?.end !== null ? isoFromDayNumber(last?.end) : null);

  return {
    personnelId,
    employeeName: stint.length ? employeeName(latestRecord) : null,
    isCurrent,
    confidence,
    matchBasis,
    designation: latestRecord?.designation || null,
    employmentStatus: latestRecord?.employment_status_name || null,
    appointmentType: last?.appointmentType || null,
    inclusiveFrom: isoFromDayNumber(first?.start),
    inclusiveTo: isCurrent ? null : isoFromDayNumber(last?.end),
    isOngoing: isCurrent,
    salary:
      latestRecord?.salary === null || latestRecord?.salary === undefined
        ? null
        : String(latestRecord.salary),
    separationDate,
    separationCause: isCurrent ? null : separationCauseLabel(latestRecord?.separation_cause),
    archived: Boolean(latestRecord?.archived_at || latestRecord?.trashed_at),
    periods: stint
      .slice()
      .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
      .map(serializePeriod),
  };
}

function buildHolder({ personnelId, isCurrent, confidence, matchBasis, periods }) {
  const stints = groupStints(periods);
  const latestStint = stints.length ? stints[stints.length - 1] : [];
  return buildHolderFromStint({
    personnelId,
    isCurrent,
    confidence,
    matchBasis,
    stint: latestStint,
  });
}

// ── MATCHING ────────────────────────────────────────────────────────────────

function matchPeriod(position, record) {
  // Only an explicit plantilla link can prove a service record belongs to this
  // exact item. Title/station matching is intentionally disabled: older records
  // did not carry plantilla IDs, so guessing produced inaccurate history.
  if (record.plantilla_id === null || record.plantilla_id === undefined) return null;
  if (String(record.plantilla_id) !== String(position.plantilla_id)) return null;
  return { confidence: 'confirmed', basis: 'Plantilla item recorded on the service record' };
}

// A plantilla item reached by title alone is still ambiguous when another item
// in the SAME unit carries the same effective title (EO 366 variants, duplicated
// items). Counting those items is what separates "confirmed" from "potential".
function titleUnitKey(position) {
  return `${position.titleInfo.key}|${position.organizationalUnitId ?? 'none'}`;
}

function buildPositionHistory(
  position,
  employeePeriods,
  occupantsByPlantilla,
  positionsByPlantilla,
  occupantsByPersonnel,
  manualHolderCount = 0,
) {
  const occupant = occupantsByPlantilla.get(String(position.plantilla_id)) || null;
  const currentPersonnelId = occupant ? String(occupant.personnel_id) : null;

  const currentPeriods = [];
  const confirmed = [];

  for (const [personnelId, employee] of employeePeriods) {
    const matches = [];
    for (const period of employee.periods) {
      const verdict = matchPeriod(position, period.record);
      if (verdict) matches.push({ ...period, ...verdict });
    }
    if (!matches.length) continue;

    if (personnelId === currentPersonnelId) {
      currentPeriods.push(...matches);
      continue;
    }

    // Each stint is a separate appointment on this item.
    for (const stint of groupStints(matches)) {
      const entry = buildHolderFromStint({
        personnelId,
        isCurrent: false,
        confidence: 'confirmed',
        matchBasis: stint[0]?.basis || 'Plantilla item recorded on the service record',
        stint,
      });
      confirmed.push(entry);
    }
  }

  const currentHolder = currentPeriods.length
    ? buildHolder({
        personnelId: currentPersonnelId,
        isCurrent: true,
        confidence: 'confirmed',
        matchBasis: 'Current plantilla assignment',
        periods: currentPeriods,
      })
    : occupant
      ? {
          personnelId: occupant.personnel_id,
          employeeName: occupant.full_name,
          isCurrent: true,
          confidence: 'confirmed',
          matchBasis: 'Current plantilla assignment',
          designation: position.positionTitle,
          employmentStatus: occupant.employment_status_name || null,
          appointmentType: null,
          inclusiveFrom: null,
          inclusiveTo: null,
          isOngoing: true,
          salary: null,
          separationDate: null,
          separationCause: null,
          archived: Boolean(occupant.archived_at || occupant.trashed_at),
          periods: [],
        }
      : null;

  if (currentHolder) currentHolder.employeeName = occupant?.full_name || currentHolder.employeeName;

  const chronologicalPrevious = confirmed
    .filter((entry) => entry.personnelId !== currentHolder?.personnelId)
    .sort((a, b) => {
      const left = dateOnly(a.inclusiveFrom) || '';
      const right = dateOnly(b.inclusiveFrom) || '';
      if (left === right) {
        return String(a.employeeName || '').localeCompare(String(b.employeeName || ''));
      }
      if (!left) return 1;
      if (!right) return -1;
      return right.localeCompare(left);
    });

  const detectedPreviousCount = chronologicalPrevious.length;
  return {
    currentHolder,
    previousHolders: chronologicalPrevious,
    potentialHolders: [],
    conflictingHolders: [],
    previousCount: detectedPreviousCount + manualHolderCount,
    detectedPreviousCount,
    manualCount: manualHolderCount,
    potentialCount: 0,
    conflictingCount: 0,
    hasHistory:
      Boolean(currentHolder) ||
      detectedPreviousCount > 0 ||
      manualHolderCount > 0,
  };
}

// ── DATASET LOADING ─────────────────────────────────────────────────────────

async function loadDataset() {
  const [[positionRows], [occupantRows], [recordRows]] = await Promise.all([
    pool.query(POSITIONS_SQL),
    pool.query(OCCUPANTS_SQL),
    pool.query(SERVICE_RECORDS_SQL),
  ]);

  const positions = positionRows.map((row) => {
    const titleInfo = analyzeTitle(row.position_title);
    return {
      plantilla_id: row.plantilla_id,
      plantillaId: row.plantilla_id,
      itemNumber: formatPlantillaNumber(row),
      positionTitle: row.position_title,
      salaryGrade: row.salary_grade === null || row.salary_grade === undefined
        ? null
        : Number(row.salary_grade),
      plantillaYear: row.plantilla_year === null || row.plantilla_year === undefined
        ? null
        : Number(row.plantilla_year),
      levelName: row.position_level_name || null,
      operatingUnitName: row.operating_unit_name || null,
      unitCode: row.unit_code || null,
      unitName: row.unit_name || null,
      placeName: row.place_name || null,
      areaCode: row.area_code_number ?? null,
      areaName: row.area_name || null,
      areaTypeCode: row.area_initial || null,
      areaTypeName: row.area_type_name || null,
      organizationalUnitId: row.organizational_unit_id ?? null,
      titleInfo,
    };
  });

  // "Operating unit" on this module is the organizational unit (the same value
  // the plantilla listing and the dashboard's overview show).
  for (const position of positions) {
    position.unitKey = titleUnitKey(position);
  }

  // Only a non-archived, non-trashed, non-deleted employee can occupy an item.
  const occupantsByPlantilla = new Map();
  for (const row of occupantRows) {
    const key = String(row.plantilla_id);
    if (!occupantsByPlantilla.has(key)) occupantsByPlantilla.set(key, row);
  }

  // Service records are grouped per employee. Suspension mirror rows describe
  // a suspension inside an existing appointment, never a new position, so they
  // are dropped before any history is derived.
  const recordsByPersonnel = new Map();
  for (const row of recordRows) {
    if (row.suspension_id) continue;
    const key = String(row.personnel_id);
    if (!recordsByPersonnel.has(key)) recordsByPersonnel.set(key, []);
    recordsByPersonnel.get(key).push({ ...row, titleInfo: analyzeTitle(row.designation) });
  }

  const employeePeriods = new Map();
  for (const [personnelId, records] of recordsByPersonnel) {
    employeePeriods.set(personnelId, { records, periods: toPeriods(records) });
  }

  const occupantsByPersonnel = new Map();
  for (const occupant of occupantsByPlantilla.values()) {
    occupantsByPersonnel.set(String(occupant.personnel_id), occupant.plantilla_id);
  }

  const positionsByPlantilla = new Map(
    positions.map((position) => [String(position.plantillaId), position]),
  );

  return {
    positions,
    occupantsByPlantilla,
    occupantsByPersonnel,
    positionsByPlantilla,
    employeePeriods,
  };
}

// ── SERIALIZATION ───────────────────────────────────────────────────────────

function serializeListing(position, history) {
  const occupant = history.currentHolder;
  return {
    plantillaId: position.plantillaId,
    itemNumber: position.itemNumber,
    positionTitle: position.positionTitle,
    salaryGrade: position.salaryGrade,
    plantillaYear: position.plantillaYear,
    operatingUnit: position.unitName,
    unitCode: position.unitCode,
    levelName: position.levelName,
    areaCode: position.areaCode,
    areaName: position.areaName,
    areaTypeCode: position.areaTypeCode,
    areaTypeName: position.areaTypeName,
    placeName: position.placeName,
    currentEmployee: occupant
      ? {
          personnelId: occupant.personnelId,
          fullName: occupant.employeeName,
          employmentStatus: occupant.employmentStatus,
        }
      : null,
    positionStatus: occupant ? 'Occupied' : 'Vacant',
    previousHoldersCount: history.previousCount,
    potentialHoldersCount: history.potentialCount,
    hasHistory: history.hasHistory,
  };
}

function holderNames(history, manualHolders = []) {
  return [
    history.currentHolder?.employeeName,
    ...history.previousHolders.map((holder) => holder.employeeName),
    ...history.potentialHolders.map((holder) => holder.employeeName),
    ...manualHolders.map((holder) => holder.holder_name),
  ].filter(Boolean);
}

function matchesQuery(value, query) {
  const needle = String(query ?? '').trim().toLowerCase();
  if (!needle) return true;
  const haystack = String(value ?? '').toLowerCase();
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

// ── DIRECT PLANTILLA EDIT ───────────────────────────────────────────────────

// Only these existing plantilla_information columns are writable. The map is
// the whitelist for the dynamic UPDATE: no request key ever becomes SQL.
const POSITION_EDIT_COLUMNS = {
  itemNumber: 'item_number',
  plantillaYear: 'plantilla_year',
  positionId: 'position_id',
  salaryGrade: 'salary_grade',
  ppaAttributionId: 'ppa_attribution_id',
  operatingUnitId: 'operating_unit_id',
  areaId: 'area_id',
  areaTypeId: 'area_type_id',
  placeAssignmentId: 'place_assignment_id',
  positionLevelId: 'position_level_id',
  organizationalUnitId: 'organizational_unit_id',
};

const POSITION_EDIT_LABELS = {
  item_number: 'Plantilla item number',
  plantilla_year: 'Plantilla year',
  position_id: 'Position title',
  salary_grade: 'Salary grade',
  ppa_attribution_id: 'P/P/A attribution',
  operating_unit_id: 'Operating unit',
  area_id: 'Area code',
  area_type_id: 'Area type',
  place_assignment_id: 'Place of assignment',
  position_level_id: 'Position level',
  organizational_unit_id: 'Organizational unit',
};

const POSITION_FK_CHECKS = {
  position_id: { table: 'positions', column: 'position_id', label: 'position title' },
  ppa_attribution_id: { table: 'ppa_attribution', column: 'ppa_attribution_id', label: 'P/P/A attribution' },
  operating_unit_id: { table: 'operating_unit', column: 'operating_unit_id', label: 'operating unit' },
  area_id: { table: 'area_code', column: 'area_id', label: 'area code' },
  area_type_id: { table: 'area_type_code', column: 'area_type_id', label: 'area type' },
  place_assignment_id: { table: 'place_assignment', column: 'place_assignment_id', label: 'place of assignment' },
  position_level_id: { table: 'position_level', column: 'position_level_id', label: 'position level' },
  organizational_unit_id: { table: 'organizational_units', column: 'id', label: 'organizational unit' },
};

const nullableNumber = (value) =>
  value === null || value === undefined || value === '' ? null : Number(value);

async function loadPositionEditRow(plantillaId) {
  const [rows] = await pool.query(POSITION_EDIT_SQL, [plantillaId]);
  return rows[0] || null;
}

function positionOptions(rows, valueKey, label) {
  return rows.map((row) => ({ value: row[valueKey], label: label(row) }));
}

async function loadPositionOptions() {
  const [
    [positions],
    [operatingUnits],
    [placeAssignments],
    [areaCodes],
    [areaTypes],
    [positionLevels],
    [ppaAttributions],
    [organizationalUnits],
  ] = await Promise.all([
    pool.query('SELECT position_id, position_code, position_title FROM positions ORDER BY position_title, position_code'),
    pool.query('SELECT operating_unit_id, operating_unit_initial, operating_unit_name FROM operating_unit ORDER BY operating_unit_name'),
    pool.query('SELECT place_assignment_id, place_name FROM place_assignment ORDER BY place_name'),
    pool.query('SELECT area_id, area_code_number, area_name FROM area_code ORDER BY area_code_number, area_name'),
    pool.query('SELECT area_type_id, area_initial, area_type_name FROM area_type_code ORDER BY area_initial, area_type_name'),
    pool.query('SELECT position_level_id, position_level_initial, position_level_name FROM position_level ORDER BY position_level_initial, position_level_name'),
    pool.query('SELECT ppa_attribution_id, attribute_value FROM ppa_attribution ORDER BY attribute_value'),
    pool.query('SELECT id, unit_code, unit_name FROM organizational_units ORDER BY unit_code, unit_name'),
  ]);

  return {
    positions: positionOptions(positions, 'position_id', (row) =>
      `${row.position_code} — ${row.position_title}`),
    operatingUnits: positionOptions(operatingUnits, 'operating_unit_id', (row) =>
      `${row.operating_unit_initial} — ${row.operating_unit_name}`),
    placeAssignments: positionOptions(placeAssignments, 'place_assignment_id', (row) =>
      row.place_name),
    areaCodes: positionOptions(areaCodes, 'area_id', (row) =>
      `${row.area_code_number} — ${row.area_name}`),
    areaTypes: positionOptions(areaTypes, 'area_type_id', (row) =>
      `${row.area_initial} — ${row.area_type_name}`),
    positionLevels: positionOptions(positionLevels, 'position_level_id', (row) =>
      `${row.position_level_initial} — ${row.position_level_name}`),
    ppaAttributions: positionOptions(ppaAttributions, 'ppa_attribution_id', (row) =>
      row.attribute_value),
    organizationalUnits: positionOptions(organizationalUnits, 'id', (row) =>
      `${row.unit_code} — ${row.unit_name}`),
  };
}

function serializePositionForEdit(row, occupant) {
  return {
    plantillaId: row.plantilla_id,
    itemNumber: row.item_number || '',
    plantillaNumber: formatPlantillaNumber(row),
    plantillaYear: nullableNumber(row.plantilla_year),
    positionId: Number(row.position_id),
    positionCode: row.position_code,
    positionTitle: row.position_title,
    salaryGrade: nullableNumber(row.salary_grade),
    ppaAttributionId: nullableNumber(row.ppa_attribution_id),
    ppaAttribution: row.ppa_name || null,
    operatingUnitId: nullableNumber(row.operating_unit_id),
    operatingUnit: row.operating_unit_name || null,
    areaId: nullableNumber(row.area_id),
    areaCode: nullableNumber(row.area_code_number),
    areaName: row.area_name || null,
    areaTypeId: nullableNumber(row.area_type_id),
    areaTypeCode: row.area_initial || null,
    areaTypeName: row.area_type_name || null,
    placeAssignmentId: nullableNumber(row.place_assignment_id),
    placeName: row.place_name || null,
    positionLevelId: nullableNumber(row.position_level_id),
    positionLevelName: row.position_level_name || null,
    organizationalUnitId: nullableNumber(row.organizational_unit_id),
    organizationalUnit: row.unit_name || null,
    currentEmployee: occupant
      ? {
          personnelId: occupant.personnel_id,
          fullName: occupant.full_name,
          employmentStatus: occupant.employment_status_name || null,
        }
      : null,
    positionStatus: occupant ? 'Occupied' : 'Vacant',
  };
}

function positionEditPayload(req) {
  const body = req.body || {};
  const payload = {};
  for (const [key, column] of Object.entries(POSITION_EDIT_COLUMNS)) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
    const raw = body[key];
    if (raw === '' || raw === null || raw === undefined) {
      payload[column] = null;
      continue;
    }
    payload[column] = key === 'itemNumber' ? String(raw).trim() : Number(raw);
  }
  return payload;
}

async function invalidPositionForeignKey(connection, payload) {
  for (const [column, check] of Object.entries(POSITION_FK_CHECKS)) {
    if (!Object.prototype.hasOwnProperty.call(payload, column) || payload[column] === null) continue;
    const [rows] = await connection.query(
      `SELECT 1 FROM ${check.table} WHERE ${check.column} = ? LIMIT 1`,
      [payload[column]],
    );
    if (!rows.length) return check.label;
  }
  return null;
}

// The schema has UNIQUE(position_id, item_number, plantilla_year). Editing any
// part of that tuple must not silently collide with another plantilla row.
async function duplicatePlantillaItem(connection, plantillaId, before, payload) {
  const next = { ...before, ...payload };
  const [rows] = await connection.query(
    `SELECT plantilla_id FROM plantilla_information
      WHERE position_id = ? AND item_number <=> ? AND plantilla_year <=> ?
        AND plantilla_id <> ?
      LIMIT 1`,
    [next.position_id, next.item_number, next.plantilla_year, plantillaId],
  );
  return rows.length > 0;
}

// ── HANDLERS ────────────────────────────────────────────────────────────────

exports.POSITION_HISTORY_LIMITATION = POSITION_HISTORY_LIMITATION;

exports.getPositionHistoryList = async (req, res) => {
  try {
    const filters = req.validatedQuery || req.query;
    const [
      {
        positions,
        occupantsByPlantilla,
        occupantsByPersonnel,
        positionsByPlantilla,
        employeePeriods,
      },
      manualByPlantilla,
    ] = await Promise.all([loadDataset(), loadAllManualHolders()]);

    const histories = new Map();
    for (const position of positions) {
      const key = String(position.plantillaId);
      const manualCount = (manualByPlantilla.get(key) || []).length;
      histories.set(
        key,
        buildPositionHistory(
          position,
          employeePeriods,
          occupantsByPlantilla,
          positionsByPlantilla,
          occupantsByPersonnel,
          manualCount,
        ),
      );
    }

    // Summary cards are computed over every plantilla item, before filters.
    let occupied = 0;
    let withHistory = 0;
    for (const position of positions) {
      const history = histories.get(String(position.plantillaId));
      if (history.currentHolder) occupied += 1;
      if (history.hasHistory) withHistory += 1;
    }

    const unitOptions = [...new Set(positions.map((position) => position.unitName).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
      .map((value) => ({ value, label: value }));

    const statusOptions = [
      ...new Set(
        [...occupantsByPlantilla.values()]
          .map((row) => row.employment_status_name)
          .filter(Boolean),
      ),
    ]
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .map((value) => ({ value, label: value }));

    const {
      search,
      title,
      item,
      employee,
      operatingUnit,
      employmentStatus,
      occupancy,
    } = filters;
    const itemNeedle = normalizeItemNumber(item);
    const searchText = String(search ?? '').trim();
    // Item numbers are compared without punctuation/spacing; titles and names
    // keep their words, so each match uses the right form of the query.
    const searchItemNeedle = normalizeItemNumber(searchText);

    const filtered = positions.filter((position) => {
      const history = histories.get(String(position.plantillaId));
      const manualHolders = manualByPlantilla.get(String(position.plantillaId)) || [];

      // One search box covers the three old fields: position title, plantilla
      // item number, or the name of any current/previous/manual holder.
      if (searchText) {
        const titleHit = matchesQuery(position.positionTitle, searchText);
        const itemHit =
          searchItemNeedle &&
          normalizeItemNumber(position.itemNumber).includes(searchItemNeedle);
        const nameHit = holderNames(history, manualHolders).some((name) =>
          matchesQuery(name, searchText),
        );
        if (!titleHit && !itemHit && !nameHit) return false;
      }

      if (title && !matchesQuery(position.positionTitle, title)) return false;
      if (itemNeedle && !normalizeItemNumber(position.itemNumber).includes(itemNeedle)) return false;
      if (operatingUnit && position.unitName !== operatingUnit) return false;

      if (employmentStatus) {
        if (history.currentHolder?.employmentStatus !== employmentStatus) return false;
      }

      if (occupancy === 'occupied' && !history.currentHolder) return false;
      if (occupancy === 'vacant' && history.currentHolder) return false;

      if (employee) {
        const names = holderNames(history, manualHolders);
        if (!names.some((name) => matchesQuery(name, employee))) return false;
      }

      return true;
    });

    log.info('list_position_history', {
      positions: positions.length,
      returned: filtered.length,
      serviceRecords: [...employeePeriods.values()].reduce(
        (total, employee) => total + employee.records.length,
        0,
      ),
    });

    res.json({
      summary: {
        total: positions.length,
        occupied,
        vacant: positions.length - occupied,
        withHistory,
      },
      filters: {
        operatingUnits: unitOptions,
        employmentStatuses: statusOptions,
      },
      positions: filtered.map((position) =>
        serializeListing(position, histories.get(String(position.plantillaId))),
      ),
      matching: { limitation: POSITION_HISTORY_LIMITATION },
    });
  } catch (err) {
    log.error('list_position_history_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load position history. Please try again.' });
  }
};

exports.getPositionHistoryDetail = async (req, res) => {
  try {
    const plantillaId = Number(req.params.plantillaId);
    const {
      positions,
      occupantsByPlantilla,
      occupantsByPersonnel,
      positionsByPlantilla,
      employeePeriods,
    } = await loadDataset();
    const position = positions.find((item) => item.plantillaId === plantillaId);

    if (!position) {
      return res.status(404).json({ error: 'Plantilla position not found.' });
    }

    const manualHolders = (await loadManualHolders(plantillaId)).map(
      serializeManualHolder
    );
    const history = buildPositionHistory(
      position,
      employeePeriods,
      occupantsByPlantilla,
      positionsByPlantilla,
      occupantsByPersonnel,
      manualHolders.length,
    );

    const detectedHolders = [
      ...(history.currentHolder ? [history.currentHolder] : []),
      ...history.previousHolders,
      ...history.potentialHolders,
    ].map((holder) => ({
      ...holder,
      // The archived/trahsed flag is about the employee record, not the
      // historical appointment; it is surfaced only as a note.
      employeeId: holder.personnelId,
      source: 'system',
      canEdit: false,
    }));

    // Manual records are additional previous holders only. They are appended
    // after the detected ones and can never become the current holder.
    const holders = [...detectedHolders, ...manualHolders];

    const occupant = occupantsByPlantilla.get(String(plantillaId)) || null;

    const notes = [];
    if (manualHolders.length > 0) {
      notes.push(
        `${manualHolders.length} previous holder${manualHolders.length === 1 ? '' : 's'} ` +
          'were entered manually. They are not used to determine the current holder.',
      );
    }
    if (!history.previousCount) {
      notes.push(
        'No earlier holder is recorded for this plantilla item. Automatic history only uses service ' +
          'records explicitly linked to this item; older records can be added manually.',
      );
    }

    res.json({
      position: {
        plantillaId: position.plantillaId,
        itemNumber: position.itemNumber,
        positionTitle: position.positionTitle,
        salaryGrade: position.salaryGrade,
        operatingUnit: position.unitName,
        unitCode: position.unitCode,
        levelName: position.levelName,
        placeName: position.placeName,
        currentEmployee: occupant
          ? {
              personnelId: occupant.personnel_id,
              fullName: occupant.full_name,
              employmentStatus: occupant.employment_status_name || null,
            }
          : null,
        positionStatus: occupant ? 'Occupied' : 'Vacant',
        assignmentStatus: occupant ? history.currentHolder?.employmentStatus || null : null,
        dateAssigned: history.currentHolder?.inclusiveFrom || null,
      },
      holders,
      counts: {
        totalHolders:
          (history.currentHolder ? 1 : 0) +
          history.previousCount +
          history.potentialCount,
        currentHolders: history.currentHolder ? 1 : 0,
        previousHolders: history.previousCount,
        potentialHolders: history.potentialCount,
        manualHolders: manualHolders.length,
      },
      notes,
      matching: { limitation: POSITION_HISTORY_LIMITATION },
    });
  } catch (err) {
    log.error('get_position_history_failed', {
      plantillaId: req.params.plantillaId,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not load this position history. Please try again.' });
  }
};

exports.getPositionForEdit = async (req, res) => {
  const plantillaId = Number(req.params.plantillaId);
  try {
    const [row, [occupants], options] = await Promise.all([
      loadPositionEditRow(plantillaId),
      pool.query(POSITION_OCCUPANT_SQL, [plantillaId]),
      loadPositionOptions(),
    ]);

    if (!row) {
      return res.status(404).json({ error: 'Plantilla position not found.' });
    }

    res.json({
      position: serializePositionForEdit(row, occupants[0]),
      options,
    });
  } catch (err) {
    log.error('get_position_for_edit_failed', {
      plantillaId,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not load this position for editing. Please try again.' });
  }
};

exports.updatePosition = async (req, res) => {
  const plantillaId = Number(req.params.plantillaId);
  const payload = positionEditPayload(req);
  const columns = Object.keys(payload);

  if (!columns.length) {
    return res.status(400).json({ error: 'No position fields were provided.' });
  }
  if (payload.position_id === null) {
    return res.status(400).json({
      error: 'Choose a valid position title.',
      fields: { positionId: 'Choose a valid position title.' },
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [beforeRows] = await connection.query(
      'SELECT * FROM plantilla_information WHERE plantilla_id = ?',
      [plantillaId],
    );
    if (!beforeRows.length) {
      await connection.rollback();
      return res.status(404).json({ error: 'Plantilla position not found.' });
    }

    const badForeignKey = await invalidPositionForeignKey(connection, payload);
    if (badForeignKey) {
      await connection.rollback();
      const message = `Choose a valid ${badForeignKey}.`;
      return res.status(400).json({ error: message });
    }
    if (await duplicatePlantillaItem(connection, plantillaId, beforeRows[0], payload)) {
      await connection.rollback();
      return res.status(409).json({
        error: 'A plantilla item with this position, item number, and year already exists.',
      });
    }

    const before = beforeRows[0];
    const changed = columns.filter(
      (column) => String(before[column] ?? '') !== String(payload[column] ?? ''),
    );
    // The SELECT above already proved the row exists. affectedRows is 0 when a
    // save sends identical values, which must still answer 200, not 404.
    await connection.query(
      `UPDATE plantilla_information
          SET ${columns.map((column) => `${column} = ?`).join(', ')}
        WHERE plantilla_id = ?`,
      [...columns.map((column) => payload[column]), plantillaId],
    );
    await connection.commit();

    const [row, [occupants]] = await Promise.all([
      loadPositionEditRow(plantillaId),
      pool.query(POSITION_OCCUPANT_SQL, [plantillaId]),
    ]);
    const position = serializePositionForEdit(row, occupants[0]);

    await logSystemEvent({
      action: 'updated position',
      description: `Plantilla item ${position.plantillaNumber}: ${
        changed.length
          ? changed.map((column) => POSITION_EDIT_LABELS[column] || column).join(', ')
          : 'no field changes'
      }`,
      actor: resolveAuditActor(req.user),
    });

    res.json({ message: 'Position updated successfully.', position });
  } catch (err) {
    await connection.rollback().catch(() => {});
    log.error('update_position_failed', { plantillaId, error: formatError(err) });
    res.status(500).json({ error: 'Could not save this position. Please try again.' });
  } finally {
    connection.release();
  }
};

// ── CREATE ─────────────────────────────────────────────────────────────────
//
// A brand-new plantilla item. The route is ADMIN-ONLY (see
// routes/positionHistoryRoutes.js). This handler touches only the existing
// plantilla_information columns the editor already writes, and checks the
// schema's UNIQUE(position_id, item_number, plantilla_year) plus every foreign
// key before inserting, so a bad request answers 400/409 instead of surfacing a
// raw MySQL 500. Employee assignment is NOT part of creation: an empty item is
// Vacant until a service record puts somebody in it.

async function plantillaItemExists(connection, payload) {
  const [rows] = await connection.query(
    `SELECT plantilla_id FROM plantilla_information
      WHERE position_id = ? AND item_number <=> ? AND plantilla_year <=> ?
      LIMIT 1`,
    [payload.position_id, payload.item_number, payload.plantilla_year],
  );
  return rows.length > 0;
}

exports.getPositionCreateOptions = async (req, res) => {
  try {
    res.json({ options: await loadPositionOptions() });
  } catch (err) {
    log.error('get_position_create_options_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load the position form options. Please try again.' });
  }
};

exports.createPosition = async (req, res) => {
  const payload = positionEditPayload(req);
  const body = req.body || {};
  // Optional new position title: when sent, the positions row is created in
  // the same transaction and its id is used for the plantilla item.
  const newTitle = typeof body.newPositionTitle === 'string' ? body.newPositionTitle.trim() : '';
  const newCode = typeof body.newPositionCode === 'string' ? body.newPositionCode.trim().toUpperCase() : '';
  const hasNewTitle = Boolean(newTitle || newCode);
  const missing = ['item_number', 'plantilla_year', 'salary_grade']
    .filter((column) => payload[column] === null || payload[column] === undefined);
  if (!hasNewTitle && (payload.position_id === null || payload.position_id === undefined)) {
    missing.unshift('position_id');
  }

  if (hasNewTitle && (!newTitle || !newCode)) {
    return res.status(400).json({
      error: 'Enter both a new position title and its position code.',
      fields: {
        ...(newTitle ? {} : { newPositionTitle: 'Position title is required.' }),
        ...(newCode ? {} : { newPositionCode: 'Position code is required.' }),
      },
    });
  }
  if (missing.length) {
    return res.status(400).json({
      error: 'Position title, plantilla item number, plantilla year and salary grade are required.',
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (hasNewTitle) {
      const [existingTitle] = await connection.query(
        'SELECT position_id FROM positions WHERE LOWER(position_title) = LOWER(?) LIMIT 1',
        [newTitle],
      );
      if (existingTitle.length) {
        await connection.rollback();
        return res.status(409).json({
          error: 'A position title with this name already exists. Pick it from the list.',
          fields: { newPositionTitle: 'Duplicate position title' },
        });
      }
      const [createdTitle] = await connection.query(
        'INSERT INTO positions (position_code, position_title) VALUES (?, ?)',
        [newCode, newTitle],
      );
      payload.position_id = createdTitle.insertId;
    }

    const badForeignKey = await invalidPositionForeignKey(connection, payload);
    if (badForeignKey) {
      await connection.rollback();
      return res.status(400).json({ error: `Choose a valid ${badForeignKey}.` });
    }
    if (await plantillaItemExists(connection, payload)) {
      await connection.rollback();
      return res.status(409).json({
        error: 'A plantilla item with this position, item number, and year already exists.',
      });
    }

    const columns = Object.keys(payload);
    const [inserted] = await connection.query(
      `INSERT INTO plantilla_information (${columns.map((column) => `\`${column}\``).join(', ')})
       VALUES (${columns.map(() => '?').join(', ')})`,
      columns.map((column) => payload[column]),
    );
    await connection.commit();

    const [row, [occupants]] = await Promise.all([
      loadPositionEditRow(inserted.insertId),
      pool.query(POSITION_OCCUPANT_SQL, [inserted.insertId]),
    ]);
    const position = serializePositionForEdit(row, occupants[0]);

    await logSystemEvent({
      action: 'added position',
      description: `Created plantilla item ${position.plantillaNumber} (${position.positionTitle}).`,
      actor: resolveAuditActor(req.user),
    });

    res.status(201).json({ message: 'Position added successfully.', position });
  } catch (err) {
    await connection.rollback().catch(() => {});
    log.error('create_position_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not add this position. Please try again.' });
  } finally {
    connection.release();
  }
};

// ── DELETING A PLANTILLA ITEM ───────────────────────────────────────────────
//
// Administrative cleanup for a plantilla item that was entered by mistake. A
// row that any employee record, service record (even a voided one) or manually
// entered previous holder still points at is NEVER deleted — those rows are the
// history — so the request is refused with the reference counts instead. The
// delete removes only the plantilla_information row.

async function plantillaReferenceCounts(connection, plantillaId) {
  const [[counts]] = await connection.query(
    `SELECT
       (SELECT COUNT(*) FROM official_employment WHERE plantilla_id = ?) AS employment,
       (SELECT COUNT(*) FROM service_record WHERE plantilla_id = ?) AS service_records,
       (SELECT COUNT(*) FROM position_history_manual WHERE plantilla_id = ?) AS manual_holders`,
    [plantillaId, plantillaId, plantillaId],
  );
  return {
    employment: Number(counts.employment) || 0,
    serviceRecords: Number(counts.service_records) || 0,
    manualHolders: Number(counts.manual_holders) || 0,
  };
}

exports.deletePosition = async (req, res) => {
  const plantillaId = Number(req.params.plantillaId);

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT pl.plantilla_id, pl.item_number, pl.plantilla_year,
              pos.position_code, pos.position_title
         FROM plantilla_information pl
         JOIN positions pos ON pos.position_id = pl.position_id
        WHERE pl.plantilla_id = ?
        FOR UPDATE`,
      [plantillaId],
    );
    const position = rows[0];
    if (!position) {
      await connection.rollback();
      return res.status(404).json({ error: 'That plantilla item no longer exists.' });
    }

    const references = await plantillaReferenceCounts(connection, plantillaId);
    const total = references.employment + references.serviceRecords + references.manualHolders;
    if (total > 0) {
      await connection.rollback();
      return res.status(409).json({
        error:
          'This plantilla item is still referenced by employee records, service records, or previous holders, ' +
          'so it cannot be deleted. Those records are the history and are never removed.',
        references,
      });
    }

    await connection.query('DELETE FROM plantilla_information WHERE plantilla_id = ?', [plantillaId]);
    await connection.commit();

    await logSystemEvent({
      action: 'deleted position',
      description: `Deleted plantilla item ${formatPlantillaNumber(position)} (${position.position_title}).`,
      actor: resolveAuditActor(req.user),
    });

    res.json({ message: 'Position deleted successfully.' });
  } catch (err) {
    await connection?.rollback().catch(() => {});
    log.error('delete_position_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not delete this position. Please try again.' });
  } finally {
    connection?.release();
  }
};

// ── MANUALLY ENTERED PREVIOUS HOLDERS ───────────────────────────────────────
//
// These rows are stored separately from personnel/service_record on purpose.
// They are past holders whose information is not in the employee database, so
// they are never used to decide who currently occupies the plantilla item.

async function loadManualHolders(plantillaId) {
  const sql =
    `SELECT * FROM position_history_manual
      WHERE plantilla_id = ? AND deleted_at IS NULL
      ORDER BY COALESCE(end_date, start_date) DESC, manual_holder_id DESC`;
  try {
    const [rows] = await pool.query(sql, [plantillaId]);
    return rows;
  } catch (err) {
    if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
    const [rows] = await pool.query(
      `SELECT manual_holder_id, plantilla_id, holder_name, position_title,
              plantilla_item_number, position_id, office_assignment, appointment_period,
              start_date, end_date, remarks, created_by, created_at, updated_at
         FROM position_history_manual
        WHERE plantilla_id = ? AND deleted_at IS NULL
        ORDER BY COALESCE(end_date, start_date) DESC, manual_holder_id DESC`,
      [plantillaId]
    );
    return rows;
  }
}

async function loadAllManualHolders() {
  const [rows] = await pool.query(
    `SELECT manual_holder_id, plantilla_id, holder_name
       FROM position_history_manual
      WHERE deleted_at IS NULL`
  );
  const byPlantilla = new Map();
  for (const row of rows) {
    const key = String(row.plantilla_id);
    if (!byPlantilla.has(key)) byPlantilla.set(key, []);
    byPlantilla.get(key).push(row);
  }
  return byPlantilla;
}

function buildManualHolderName({ firstName, middleName, lastName, suffixName }) {
  const first = String(firstName || '').trim();
  const middle = String(middleName || '').trim();
  const last = String(lastName || '').trim();
  const suffix = String(suffixName || '').trim();
  const base = [first, middle, last].filter(Boolean).join(' ');
  return suffix ? `${base}, ${suffix}` : base;
}

function serializeManualHolder(row) {
  const startDate = row.start_date || null;
  const endDate = row.end_date || null;
  return {
    manualHolderId: row.manual_holder_id,
    plantillaId: row.plantilla_id,
    employeeName: row.holder_name,
    firstName: row.first_name || null,
    middleName: row.middle_name || null,
    lastName: row.last_name || null,
    suffixName: row.suffix_name || null,
    personnelId: null,
    employeeId: null,
    isCurrent: false,
    confidence: 'manual',
    matchBasis: 'Manually entered historical record',
    source: 'manual',
    canEdit: true,
    designation: row.position_title || null,
    positionTitle: row.position_title || null,
    plantillaItemNumber: row.plantilla_item_number || null,
    positionId: row.position_id || null,
    officeAssignment: row.office_assignment || null,
    employmentStatus: null,
    appointmentType: null,
    inclusiveFrom: startDate,
    inclusiveTo: endDate,
    separationDate: endDate,
    separationCause: null,
    isOngoing: !endDate,
    salary: null,
    createdBy: row.created_by || null,
    periods: [],
  };
}

function normalizeHolderName(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function periodsOverlap(leftStart, leftEnd, rightStart, rightEnd) {
  const left = leftStart || '0000-00-00';
  const right = rightStart || '0000-00-00';
  return (
    (!leftEnd || !rightStart || leftEnd >= rightStart) &&
    (!rightEnd || !leftStart || rightEnd >= leftStart)
  );
}

function manualPayload(req) {
  const b = req.body || {};
  const text = (key) => (b[key] === undefined || b[key] === null ? null : String(b[key]).trim() || null);
  const firstName = text('firstName');
  const middleName = text('middleName');
  const lastName = text('lastName');
  const suffixName = text('suffixName');
  const holderName = text('holderName') || buildManualHolderName({ firstName, middleName, lastName, suffixName });
  return {
    holderName,
    firstName,
    middleName,
    lastName,
    suffixName,
    startDate: text('startDate'),
    endDate: text('endDate'),
  };
}

function invalidDateRange(payload) {
  return Boolean(
    payload.startDate && payload.endDate && payload.endDate < payload.startDate
  );
}

async function dateRangeConflict(connection, plantillaId, payload, excludeId = null) {
  const [manualRows] = await connection.query(
    `SELECT manual_holder_id, holder_name, start_date, end_date
       FROM position_history_manual
      WHERE plantilla_id = ? AND deleted_at IS NULL`,
    [plantillaId]
  );
  const name = normalizeHolderName(payload.holderName);
  const manualConflict = manualRows.some(
    (row) =>
      row.manual_holder_id !== excludeId &&
      normalizeHolderName(row.holder_name) === name &&
      periodsOverlap(
        row.start_date ? String(row.start_date).slice(0, 10) : null,
        row.end_date ? String(row.end_date).slice(0, 10) : null,
        payload.startDate,
        payload.endDate
      )
  );
  if (manualConflict) return true;

  // An employee with the same name already assigned to this item is already
  // represented by automatic detection; do not add a second manual copy.
  const [detectedRows] = await connection.query(
    `SELECT p.first_name, p.middle_name, p.last_name, p.suffix_name, sr.date_from, sr.date_to
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       JOIN personnel p ON p.personnel_id = oe.personnel_id
      WHERE oe.plantilla_id = ? AND sr.voided_at IS NULL AND p.deleted_at IS NULL`,
    [plantillaId]
  );
  return detectedRows.some((row) => {
    const detectedName = normalizeHolderName(
      [row.first_name, row.middle_name, row.last_name, row.suffix_name].filter(Boolean).join(' ')
    );
    return (
      detectedName === name &&
      periodsOverlap(
        row.date_from ? String(row.date_from).slice(0, 10) : null,
        row.date_to ? String(row.date_to).slice(0, 10) : null,
        payload.startDate,
        payload.endDate
      )
    );
  });
}

exports.createManualHolder = async (req, res) => {
  const payload = manualPayload(req);
  const plantillaId = Number(req.params.plantillaId);
  if (invalidDateRange(payload)) {
    return res.status(400).json({
      error: 'End date cannot be earlier than the start date.',
      fields: { endDate: 'End date cannot be earlier than the start date.' },
    });
  }

  const connection = await pool.getConnection();
  try {
    const [positionRows] = await connection.query(
    'SELECT pl.plantilla_id, pos.position_title, pl.item_number AS plantilla_item_number, opu.operating_unit_name AS office_assignment FROM plantilla_information pl JOIN positions pos ON pos.position_id = pl.position_id LEFT JOIN operating_unit opu ON opu.operating_unit_id = pl.operating_unit_id WHERE pl.plantilla_id = ?',
    [plantillaId]
  );
  if (!positionRows.length) {
    return res.status(404).json({ error: 'Plantilla position not found.' });
  }
  const position = positionRows[0];
  await connection.beginTransaction();
    if (await dateRangeConflict(connection, plantillaId, payload)) {
      await connection.rollback();
      return res.status(409).json({
        error: 'This holder already has a manual or system-detected record overlapping that period.',
      });
    }

    const [result] = await connection.query(
      `INSERT INTO position_history_manual
         (plantilla_id, holder_name, first_name, middle_name, last_name, suffix_name,
          position_title, plantilla_item_number, position_id, office_assignment,
          start_date, end_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        plantillaId,
        payload.holderName,
        payload.firstName,
        payload.middleName,
        payload.lastName,
        payload.suffixName,
        position.position_title,
        position.plantilla_item_number,
        String(position.plantilla_id),
        position.office_assignment,
        payload.startDate,
        payload.endDate,
         resolveAuditActor(req.user),
      ]
    );
    await connection.commit();
    await logSystemEvent({
      action: 'position history manual holder added',
      description: `Added a previous holder for plantilla item ${position.plantilla_item_number || plantillaId}: ${payload.holderName}.`,
      actor: resolveAuditActor(req.user),
    });
    const [rows] = await pool.query(
      'SELECT * FROM position_history_manual WHERE manual_holder_id = ?',
      [result.insertId]
    );
    res.status(201).json({
      message: 'Previous position holder added.',
      manualHolder: serializeManualHolder(rows[0]),
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    log.error('create_manual_holder_failed', {
      plantillaId,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not add the previous position holder.' });
  } finally {
    connection.release();
  }
};

exports.updateManualHolder = async (req, res) => {
  const payload = manualPayload(req);
  const plantillaId = Number(req.params.plantillaId);
  const manualId = Number(req.params.manualId);
  if (invalidDateRange(payload)) {
    return res.status(400).json({
      error: 'End date cannot be earlier than the start date.',
      fields: { endDate: 'End date cannot be earlier than the start date.' },
    });
  }

  const connection = await pool.getConnection();
  try {
    const [existing] = await connection.query(
      `SELECT manual_holder_id FROM position_history_manual
        WHERE manual_holder_id = ? AND plantilla_id = ? AND deleted_at IS NULL`,
      [manualId, plantillaId]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Manual position holder not found.' });
    }
    await connection.beginTransaction();
    if (await dateRangeConflict(connection, plantillaId, payload, manualId)) {
      await connection.rollback();
      return res.status(409).json({
        error: 'This holder already has a manual or system-detected record overlapping that period.',
      });
    }

    const [positionRows] = await connection.query(
      'SELECT pl.plantilla_id, pos.position_title, pl.item_number AS plantilla_item_number, opu.operating_unit_name AS office_assignment FROM plantilla_information pl JOIN positions pos ON pos.position_id = pl.position_id LEFT JOIN operating_unit opu ON opu.operating_unit_id = pl.operating_unit_id WHERE pl.plantilla_id = ?',
      [plantillaId]
    );
    const position = positionRows[0];
    if (!position) {
      await connection.rollback();
      return res.status(404).json({ error: 'Plantilla position not found.' });
    }

    await connection.query(
      `UPDATE position_history_manual
          SET holder_name = ?, first_name = ?, middle_name = ?, last_name = ?, suffix_name = ?,
              position_title = ?, plantilla_item_number = ?, position_id = ?, office_assignment = ?,
              start_date = ?, end_date = ?
        WHERE manual_holder_id = ? AND plantilla_id = ? AND deleted_at IS NULL`,
      [
        payload.holderName,
        payload.firstName,
        payload.middleName,
        payload.lastName,
        payload.suffixName,
        position.position_title,
        position.plantilla_item_number,
        String(position.plantilla_id),
        position.office_assignment,
        payload.startDate,
        payload.endDate,
         manualId,
        plantillaId,
      ]
    );
    await connection.commit();
    await logSystemEvent({
      action: 'position history manual holder updated',
      description: `Updated a previous holder for plantilla item ${position.plantilla_item_number || plantillaId}: ${payload.holderName}.`,
      actor: resolveAuditActor(req.user),
    });
    const [rows] = await pool.query(
      'SELECT * FROM position_history_manual WHERE manual_holder_id = ?',
      [manualId]
    );
    res.json({
      message: 'Previous position holder updated.',
      manualHolder: serializeManualHolder(rows[0]),
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    log.error('update_manual_holder_failed', {
      plantillaId,
      manualId,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not update the previous position holder.' });
  } finally {
    connection.release();
  }
};

exports.deleteManualHolder = async (req, res) => {
  const plantillaId = Number(req.params.plantillaId);
  const manualId = Number(req.params.manualId);
  try {
    const [result] = await pool.query(
      `UPDATE position_history_manual
          SET deleted_at = NOW()
        WHERE manual_holder_id = ? AND plantilla_id = ? AND deleted_at IS NULL`,
      [manualId, plantillaId]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Manual position holder not found.' });
    }
    await logSystemEvent({
      action: 'position history manual holder removed',
      description: `Removed a previous holder from plantilla item ${plantillaId}.`,
      actor: resolveAuditActor(req.user),
    });
    res.json({ message: 'Previous position holder removed.' });
  } catch (err) {
    log.error('delete_manual_holder_failed', {
      plantillaId,
      manualId,
      error: formatError(err),
    });
    res.status(500).json({ error: 'Could not remove the previous position holder.' });
  }
};
