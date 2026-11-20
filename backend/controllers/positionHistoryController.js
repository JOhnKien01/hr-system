const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { resolveAuditActor } = require('../utils/auditActor');
const {
  analyzeTitle,
  formatPlantillaNumber,
  normalizeItemNumber,
  stationMatches,
  titlesAlign,
} = require('../utils/positionMatching');

const log = createLogger('position-history');

const MS_PER_DAY = 86400000;

// Shown on the detail page so the page never implies more certainty than the
// data supports. Deliberately short — it is a footnote, not a banner.
const POSITION_HISTORY_LIMITATION =
  'Previous holders are matched from the designation and station recorded in each service record. ' +
  'Service records kept before a plantilla item was stored on the record cannot prove which of two ' +
  'items sharing the same title and station a holder occupied, so those matches are shown as potential. ' +
  'Previous-holder counts include them, because the service records place them on the item in succession.';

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
         pos.position_code, pos.position_title,
         ou.unit_code, ou.unit_name,
         opu.operating_unit_name,
         pa.place_name,
         plv.position_level_name
  FROM plantilla_information pl
  JOIN positions pos ON pos.position_id = pl.position_id
  LEFT JOIN organizational_units ou ON ou.id = pl.organizational_unit_id
  LEFT JOIN operating_unit opu ON opu.operating_unit_id = pl.operating_unit_id
  LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
  LEFT JOIN position_level plv ON plv.position_level_id = pl.position_level_id
  ORDER BY ou.unit_code, pos.position_title, pl.item_number, pl.plantilla_year
`;

const OCCUPANTS_SQL = `
  SELECT oe.plantilla_id, oe.official_employment_id, oe.personnel_id,
         CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS full_name,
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
    AND p.archived_at IS NULL
    AND p.trashed_at IS NULL
  ORDER BY oe.plantilla_id, oe.official_employment_id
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
  return [row.first_name, row.middle_name, row.last_name]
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

function buildHolder({ personnelId, isCurrent, confidence, matchBasis, periods }) {
  const stints = groupStints(periods);
  const latestStint = stints.length ? stints[stints.length - 1] : [];
  const first = latestStint[0] || null;
  const last = latestStint[latestStint.length - 1] || null;
  const latestRecord = last?.record || null;

  // A current holder is ongoing by definition (the plantilla assignment is
  // open), so the end is "Present" and no separation cause is shown. For a
  // previous holder the recorded separation wins over the derived period end.
  const separationDate = isCurrent
    ? null
    : dateOnly(latestRecord?.separation_date) || (last?.end !== null ? isoFromDayNumber(last?.end) : null);

  return {
    personnelId,
    employeeName: periods.length ? employeeName(latestRecord) : null,
    isCurrent,
    confidence,
    matchBasis,
    designation: latestRecord?.designation || null,
    employmentStatus: latestRecord?.employment_status_name || null,
    appointmentType: last?.appointmentType || null,
    inclusiveFrom: isoFromDayNumber(first?.start),
    inclusiveTo: isCurrent ? null : isoFromDayNumber(last?.end),
    isOngoing: isCurrent,
    salary: latestRecord?.salary === null || latestRecord?.salary === undefined
      ? null
      : String(latestRecord.salary),
    separationDate,
    separationCause: isCurrent ? null : separationCauseLabel(latestRecord?.separation_cause),
    archived: Boolean(latestRecord?.archived_at || latestRecord?.trashed_at),
    periods: periods
      .slice()
      .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
      .map(serializePeriod),
  };
}

// ── MATCHING ────────────────────────────────────────────────────────────────

function matchPeriod(position, record) {
  // A record written after the plantilla link was added is authoritative: no
  // title/station guessing is needed, and a different item is a different
  // position even when the title matches.
  if (record.plantilla_id !== null && record.plantilla_id !== undefined) {
    return String(record.plantilla_id) === String(position.plantilla_id)
      ? { confidence: 'confirmed', basis: 'Plantilla item recorded on the service record' }
      : null;
  }

  if (!titlesAlign(record.titleInfo, position.titleInfo)) return null;

  const station = String(record.station_name || '').trim();
  if (!station) {
    return {
      confidence: 'potential',
      basis: 'Position title only — the service record has no station',
    };
  }

  if (!stationMatches(position, station)) return null;

  if ((position.titleUnitCount || 1) > 1) {
    return {
      confidence: 'potential',
      basis: 'Title and station match, but several plantilla items share this title in the same unit',
    };
  }

  return {
    confidence: 'confirmed',
    basis: 'Position title and station (unique plantilla item)',
  };
}

// A plantilla item reached by title alone is still ambiguous when another item
// in the SAME unit carries the same effective title (EO 366 variants, duplicated
// items). Counting those items is what separates "confirmed" from "potential".
function titleUnitKey(position) {
  return `${position.titleInfo.key}|${position.organizationalUnitId ?? 'none'}`;
}

function buildPositionHistory(position, employeePeriods, occupantsByPlantilla, positionsByPlantilla, occupantsByPersonnel) {
  const occupant = occupantsByPlantilla.get(String(position.plantilla_id)) || null;
  const currentPersonnelId = occupant ? String(occupant.personnel_id) : null;

  const currentPeriods = [];
  const confirmed = [];
  const potential = [];

  for (const [personnelId, employee] of employeePeriods) {
    const matches = [];
    for (const period of employee.periods) {
      const verdict = matchPeriod(position, period.record);
      if (verdict) matches.push({ ...period, ...verdict });
    }
    if (!matches.length) continue;

    // An employee who currently occupies a DIFFERENT item with the same title
    // in the same unit is almost certainly the holder of that sibling item, not
    // a previous holder of this one. Listing them would merge two identical
    // titles into one history, which the records cannot justify.
    const heldItem = occupantsByPersonnel.get(personnelId);
    if (heldItem !== undefined && String(heldItem) !== String(position.plantilla_id)) {
      const sibling = positionsByPlantilla.get(String(heldItem));
      if (sibling && sibling.unitKey === position.unitKey) continue;
    }

    if (personnelId === currentPersonnelId) {
      // The current occupant is confirmed by the plantilla assignment itself;
      // station matching is only used to locate the appointment's start date.
      const currentMatches = employee.periods.filter(
        (period) =>
          (period.record.plantilla_id !== null &&
            period.record.plantilla_id !== undefined &&
            String(period.record.plantilla_id) === String(position.plantilla_id)) ||
          titlesAlign(period.record.titleInfo, position.titleInfo),
      );
      currentPeriods.push(...(currentMatches.length ? currentMatches : matches));
      continue;
    }

    const confirmedMatches = matches.filter((match) => match.confidence === 'confirmed');
    const basis = confirmedMatches[0]?.basis || matches[0]?.basis || null;
    const entry = buildHolder({
      personnelId,
      isCurrent: false,
      confidence: confirmedMatches.length ? 'confirmed' : 'potential',
      matchBasis: basis,
      periods: matches,
    });
    if (entry.confidence === 'confirmed') confirmed.push(entry);
    else potential.push(entry);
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
          archived: false,
          periods: [],
        }
      : null;

  if (currentHolder) currentHolder.employeeName = occupant?.full_name || currentHolder.employeeName;

  // ── SUCCESSION ORDER ──
  // One plantilla item has one occupant at a time, so a service record whose
  // stint overlaps the current holder's recorded tenure cannot describe this
  // item's succession — it belongs to a sibling item that carries the same
  // designation and station. Such a match is downgraded to potential instead of
  // being counted as a holder. Records with no end date count as overlapping
  // when the current holder's start is known, because two open appointments
  // cannot share one item.
  const currentStart = dayNumber(currentHolder?.inclusiveFrom);
  const chronologicalPrevious = [];
  const chronologicalPotential = [];
  const conflicting = [];

  for (const entry of [...confirmed, ...potential]) {
    const end = dayNumber(entry.separationDate) ?? dayNumber(entry.inclusiveTo);
    const overlapsCurrent =
      currentHolder && currentStart !== null && (end === null || end >= currentStart);

    if (overlapsCurrent) {
      // Not part of this item's succession: the occupant recorded by the
      // plantilla assignment already held the item during those dates.
      entry.confidence = 'potential';
      entry.matchBasis =
        'Designation and station match, but the recorded dates overlap the current holder';
      conflicting.push(entry);
      continue;
    }

    if (entry.confidence === 'confirmed') chronologicalPrevious.push(entry);
    else chronologicalPotential.push(entry);
  }

  // Most recent appointment first; entries without a recorded start sink to
  // the end so a missing date never outranks a real one.
  const byRecency = (a, b) => {
    const left = dateOnly(a.inclusiveFrom) || '';
    const right = dateOnly(b.inclusiveFrom) || '';
    if (left === right) {
      return String(a.employeeName || '').localeCompare(String(b.employeeName || ''));
    }
    if (!left) return 1;
    if (!right) return -1;
    return right.localeCompare(left);
  };
  chronologicalPrevious.sort(byRecency);
  chronologicalPotential.sort(byRecency);

  // Only holders the records can place on this exact item are counted. A
  // designation + station match stays a potential holder: the same record can
  // match several items that share a title, and counting it on each of them
  // would report one person as the previous holder of dozens of positions.
  return {
    currentHolder,
    previousHolders: chronologicalPrevious,
    potentialHolders: chronologicalPotential,
    conflictingHolders: conflicting,
    previousCount: chronologicalPrevious.length,
    potentialCount: chronologicalPotential.length,
    conflictingCount: conflicting.length,
    hasHistory: chronologicalPrevious.length > 0,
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
      levelName: row.position_level_name || null,
      operatingUnitName: row.operating_unit_name || null,
      unitCode: row.unit_code || null,
      unitName: row.unit_name || null,
      placeName: row.place_name || null,
      organizationalUnitId: row.organizational_unit_id ?? null,
      titleInfo,
    };
  });

  // "Operating unit" on this module is the organizational unit (the same value
  // the plantilla listing and the dashboard's overview show).
  for (const position of positions) {
    position.unitKey = titleUnitKey(position);
  }
  const titleUnitCounts = new Map();
  for (const position of positions) {
    titleUnitCounts.set(position.unitKey, (titleUnitCounts.get(position.unitKey) || 0) + 1);
  }
  for (const position of positions) {
    position.titleUnitCount = titleUnitCounts.get(position.unitKey) || 1;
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
    operatingUnit: position.unitName,
    unitCode: position.unitCode,
    levelName: position.levelName,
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

function holderNames(history) {
  return [
    history.currentHolder?.employeeName,
    ...history.previousHolders.map((holder) => holder.employeeName),
    ...history.potentialHolders.map((holder) => holder.employeeName),
  ].filter(Boolean);
}

function matchesQuery(value, query) {
  const needle = String(query ?? '').trim().toLowerCase();
  if (!needle) return true;
  const haystack = String(value ?? '').toLowerCase();
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

// ── HANDLERS ────────────────────────────────────────────────────────────────

exports.POSITION_HISTORY_LIMITATION = POSITION_HISTORY_LIMITATION;

exports.getPositionHistoryList = async (req, res) => {
  try {
    const {
      positions,
      occupantsByPlantilla,
      occupantsByPersonnel,
      positionsByPlantilla,
      employeePeriods,
    } = await loadDataset();

    const histories = new Map();
    for (const position of positions) {
      histories.set(
        String(position.plantillaId),
        buildPositionHistory(
          position,
          employeePeriods,
          occupantsByPlantilla,
          positionsByPlantilla,
          occupantsByPersonnel,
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
    } = req.query;
    const itemNeedle = normalizeItemNumber(item);
    const searchText = String(search ?? '').trim();
    // Item numbers are compared without punctuation/spacing; titles and names
    // keep their words, so each match uses the right form of the query.
    const searchItemNeedle = normalizeItemNumber(searchText);

    const filtered = positions.filter((position) => {
      const history = histories.get(String(position.plantillaId));

      // One search box covers the three old fields: position title, plantilla
      // item number, or the name of any current/previous holder.
      if (searchText) {
        const titleHit = matchesQuery(position.positionTitle, searchText);
        const itemHit = searchItemNeedle
          && normalizeItemNumber(position.itemNumber).includes(searchItemNeedle);
        const nameHit = holderNames(history).some((name) => matchesQuery(name, searchText));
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
        const names = holderNames(history);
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

    const history = buildPositionHistory(
      position,
      employeePeriods,
      occupantsByPlantilla,
      positionsByPlantilla,
      occupantsByPersonnel,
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
    const manualHolders = (await loadManualHolders(plantillaId)).map(
      serializeManualHolder
    );
    const holders = [...detectedHolders, ...manualHolders];

    const occupant = occupantsByPlantilla.get(String(plantillaId)) || null;

    const notes = [];
    if ((position.titleUnitCount || 1) > 1) {
      notes.push(
        'More than one plantilla item in this unit carries this position title, so service records ' +
          'that only match by title and station are listed as potential holders.',
      );
    }
    if (history.potentialCount > 0) {
      notes.push(
        `${history.potentialCount} potential holder${history.potentialCount === 1 ? '' : 's'} ` +
          'could not be confirmed as the occupant of this exact item with the records on file.',
      );
    }
    if (history.conflictingCount > 0) {
      const names = history.conflictingHolders
        .map((holder) => holder.employeeName)
        .filter(Boolean);
      const who = names.length ? names.join(', ') : 'A matching record';
      notes.push(
        `${who}${names.length === 1 ? ' has' : ' have'} service records that overlap the current ` +
          `holder's recorded dates, so ${names.length === 1 ? 'it is' : 'they are'} not counted as ` +
          'a previous holder.',
      );
    }
    if (manualHolders.length > 0) {
      notes.push(
        `${manualHolders.length} previous holder${manualHolders.length === 1 ? '' : 's'} ` +
          'were entered manually because no employee record exists for them. They are never ' +
          'used to determine the current holder.',
      );
    }
    if (!history.previousCount) {
      notes.push(
        'No earlier holder could be established from the service records on file. Service records ' +
          'only exist for employees whose appointment history has been recorded.',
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
        assignmentStatus: occupant
          ? history.currentHolder?.employmentStatus || 'Assigned'
          : 'Unassigned',
        dateAssigned: history.currentHolder?.inclusiveFrom || null,
      },
      holders,
      counts: {
        totalHolders:
          (history.currentHolder ? 1 : 0) +
          history.previousCount +
          history.potentialCount +
          manualHolders.length,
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

// ── MANUALLY ENTERED PREVIOUS HOLDERS ───────────────────────────────────────
//
// These rows are stored separately from personnel/service_record on purpose.
// They are past holders whose information is not in the employee database, so
// they are never used to decide who currently occupies the plantilla item.

async function loadManualHolders(plantillaId) {
  const [rows] = await pool.query(
    `SELECT manual_holder_id, plantilla_id, holder_name, position_title,
            plantilla_item_number, position_id, office_assignment,
            appointment_period, start_date, end_date, remarks, created_by,
            created_at, updated_at
       FROM position_history_manual
      WHERE plantilla_id = ? AND deleted_at IS NULL
      ORDER BY COALESCE(end_date, start_date) DESC, manual_holder_id DESC`,
    [plantillaId]
  );
  return rows;
}

function serializeManualHolder(row) {
  const startDate = row.start_date || null;
  const endDate = row.end_date || null;
  return {
    manualHolderId: row.manual_holder_id,
    plantillaId: row.plantilla_id,
    employeeName: row.holder_name,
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
    appointmentPeriod: row.appointment_period || null,
    employmentStatus: null,
    appointmentType: row.appointment_period || null,
    inclusiveFrom: startDate,
    inclusiveTo: endDate,
    separationDate: endDate,
    separationCause: null,
    isOngoing: !endDate,
    salary: null,
    remarks: row.remarks || null,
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
  return {
    holderName: text('holderName'),
    positionTitle: text('positionTitle'),
    plantillaItemNumber: text('plantillaItemNumber'),
    positionId: text('positionId'),
    officeAssignment: text('officeAssignment'),
    appointmentPeriod: text('appointmentPeriod'),
    startDate: text('startDate'),
    endDate: text('endDate'),
    remarks: text('remarks'),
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
    `SELECT p.first_name, p.middle_name, p.last_name, sr.date_from, sr.date_to
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       JOIN personnel p ON p.personnel_id = oe.personnel_id
      WHERE oe.plantilla_id = ? AND sr.voided_at IS NULL AND p.deleted_at IS NULL`,
    [plantillaId]
  );
  return detectedRows.some((row) => {
    const detectedName = normalizeHolderName(
      [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ')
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
    const [positions] = await connection.query(
      'SELECT plantilla_id FROM plantilla_information WHERE plantilla_id = ?',
      [plantillaId]
    );
    if (!positions.length) {
      return res.status(404).json({ error: 'Plantilla position not found.' });
    }
    await connection.beginTransaction();
    if (await dateRangeConflict(connection, plantillaId, payload)) {
      await connection.rollback();
      return res.status(409).json({
        error: 'This holder already has a manual or system-detected record overlapping that period.',
      });
    }

    const [result] = await connection.query(
      `INSERT INTO position_history_manual
        (plantilla_id, holder_name, position_title, plantilla_item_number,
         position_id, office_assignment, appointment_period, start_date,
         end_date, remarks, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        plantillaId,
        payload.holderName,
        payload.positionTitle,
        payload.plantillaItemNumber,
        payload.positionId,
        payload.officeAssignment,
        payload.appointmentPeriod,
        payload.startDate,
        payload.endDate,
        payload.remarks,
        resolveAuditActor(req.user),
      ]
    );
    await connection.commit();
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

    await connection.query(
      `UPDATE position_history_manual
          SET holder_name = ?, position_title = ?, plantilla_item_number = ?,
              position_id = ?, office_assignment = ?, appointment_period = ?,
              start_date = ?, end_date = ?, remarks = ?
        WHERE manual_holder_id = ? AND plantilla_id = ? AND deleted_at IS NULL`,
      [
        payload.holderName,
        payload.positionTitle,
        payload.plantillaItemNumber,
        payload.positionId,
        payload.officeAssignment,
        payload.appointmentPeriod,
        payload.startDate,
        payload.endDate,
        payload.remarks,
        manualId,
        plantillaId,
      ]
    );
    await connection.commit();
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
