/**
 * Position Title History — frontend-only derivation helpers.
 *
 * Everything here is computed from the existing API payloads:
 *   - GET /employees/organizational-units  → plantilla items incl. vacant ones
 *   - GET /employees                       → current plantilla holders
 *   - GET /employees/state/archived        → former holders whose records were archived
 *   - GET /employees/:id/service-record    → per-employee service history
 *
 * Service records store the designation (position title) and station — they do
 * NOT store a plantilla item id or number. History is therefore matched by
 * normalized designation (plus station when several plantilla items share the
 * title), and every uncertain match is labelled instead of being presented as
 * fact. Nothing in this module persists data or changes backend behaviour.
 */

import { formatDisplayDate } from "./date.js";
import { formatEmployeeName } from "./display.js";

const MS_PER_DAY = 86400000;
const AVERAGE_DAYS_PER_MONTH = 30.4375;

export const POSITION_HISTORY_LIMITATION =
  "Service records store the designation (position title) and station, not the plantilla item number. Previous holders are matched by position title, with the station used to separate items that share a title.";

export const RECOMMENDATION_DISCLAIMER =
  "These recommendations are generated from recorded service history only. They are not CSC qualification assessments, eligibility determinations, or promotion decisions.";

export const RECOMMENDATION_CATEGORIES = {
  exact: {
    key: "exact",
    label: "Exact Previous Position Experience",
    shortLabel: "Exact position",
    order: 0,
  },
  equivalent: {
    key: "equivalent",
    label: "Equivalent Position Experience",
    shortLabel: "Equivalent position",
    order: 1,
  },
  related: {
    key: "related",
    label: "Related Position Experience",
    shortLabel: "Related position",
    order: 2,
  },
};

// Generic words that appear in many unrelated designations. They are ignored
// when deciding whether two titles are "related", so "Security Officer" and
// "Administrative Officer" are not treated as related just because both are
// officers.
const GENERIC_TITLE_TOKENS = new Set([
  "the", "and", "for", "of", "in", "at", "to", "with", "per",
  "officer", "assistant", "staff", "aide", "office", "division",
  "section", "unit", "department", "service", "services", "bureau",
  "general", "senior", "junior", "chief", "head", "regional",
  "central", "national", "assistant", "associate", "position",
]);

// ── TEXT NORMALIZATION ──────────────────────────────────────────────────────

export function normalizeTitle(value) {
  return String(value ?? "")
    .replace(/[“”"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function normalizeItemNumber(value) {
  return String(value ?? "")
    .replace(/\s+/g, "")
    .trim()
    .toUpperCase();
}

function titleBase(value) {
  let base = normalizeTitle(value)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!base) return "";

  // Strip a trailing level marker ("III", "IV", "2") so titles that differ
  // only by occupational level can be compared as equivalent experience.
  if (/(?:^|\s)(i{1,3}|iv|v|vi{1,3}|ix|x)$/i.test(base)) {
    base = base.replace(/(?:^|\s)(i{1,3}|iv|v|vi{1,3}|ix|x)$/i, "").trim();
  } else {
    base = base.replace(/(?:^|\s)\d{1,2}$/, "").trim();
  }

  return base;
}

export function titleTokens(value) {
  return titleBase(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !GENERIC_TITLE_TOKENS.has(token));
}

export function titlesMatch(a, b) {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  return Boolean(left) && left === right;
}

export function titlesEquivalent(a, b) {
  if (titlesMatch(a, b)) return false;
  const left = titleBase(a);
  const right = titleBase(b);
  return Boolean(left) && left === right;
}

export function titlesRelated(a, b) {
  if (titlesMatch(a, b) || titlesEquivalent(a, b)) return false;
  const left = new Set(titleTokens(a));
  return titleTokens(b).some((token) => left.has(token));
}

// ── DATES / DURATIONS ───────────────────────────────────────────────────────

function startOfUtcDay(value) {
  if (!value) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate(),
    ));
  }

  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : startOfUtcDay(parsed);
  }

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toDateValue(value) {
  return startOfUtcDay(value);
}

export function toIsoDate(value) {
  const date = startOfUtcDay(value);
  return date ? date.toISOString().slice(0, 10) : null;
}

function addDays(date, amount) {
  return date ? new Date(date.getTime() + amount * MS_PER_DAY) : null;
}

function daysBetween(later, earlier) {
  return later && earlier ? Math.round((later.getTime() - earlier.getTime()) / MS_PER_DAY) : null;
}

export function monthsBetween(start, end) {
  const first = startOfUtcDay(start);
  const last = startOfUtcDay(end);
  if (!first || !last) return null;
  const days = daysBetween(last, first);
  if (days === null || days < 0) return 0;
  return (days + 1) / AVERAGE_DAYS_PER_MONTH;
}

/**
 * Human-readable duration from a month count, e.g. "2 yrs 3 mos". Returns null
 * when the count cannot be computed, so callers can show "Not calculable"
 * instead of inventing experience.
 */
export function formatMonthSpan(months) {
  if (months === null || months === undefined || !Number.isFinite(months)) {
    return null;
  }

  const total = Math.max(0, Math.round(months));
  if (total < 1) return "Less than a month";

  const years = Math.floor(total / 12);
  const remaining = total % 12;
  const yearText = years ? `${years} yr${years === 1 ? "" : "s"}` : "";
  const monthText = remaining ? `${remaining} mo${remaining === 1 ? "" : "s"}` : "";

  return [yearText, monthText].filter(Boolean).join(" ");
}

// ── SERVICE RECORD PERIODS ──────────────────────────────────────────────────

/**
 * Turn one employee's service records into assignment periods.
 *
 * A row with no date_to ends the day before the next row starts (the ledger
 * convention used by the Service Record page); the last row stays open. Rows
 * mirrored from a suspension are skipped — they describe a suspension during
 * an existing assignment, not a new position assignment.
 *
 * Derived end dates are flagged with `endIsInferred` so the UI never presents
 * them as stored dates.
 */
export function assignmentPeriods(records) {
  const sorted = (Array.isArray(records) ? records : [])
    .filter((record) => record && !Number(record.suspension_id))
    .map((record, index) => ({
      record,
      start: startOfUtcDay(record.date_from),
      id: Number(record.service_record_id) || index,
    }))
    .sort((a, b) => {
      const left = a.start ? a.start.getTime() : Infinity;
      const right = b.start ? b.start.getTime() : Infinity;
      if (left !== right) return left - right;
      return a.id - b.id;
    });

  return sorted.map((item, index) => {
    const nextStart = sorted[index + 1]?.start ?? null;
    const storedEnd = startOfUtcDay(item.record.date_to);
    const end = storedEnd || (nextStart ? addDays(nextStart, -1) : null);

    return {
      record: item.record,
      start: item.start,
      end,
      open: !end,
      endIsInferred: !storedEnd && Boolean(nextStart),
    };
  });
}

function periodsByEmployee(employees, recordsByEmployee) {
  const map = new Map();
  for (const employee of employees) {
    const employeeId = String(employee?.employee_id ?? "");
    if (!employeeId) continue;
    const records = recordsByEmployee?.[employeeId] ?? recordsByEmployee?.[employee?.employee_id] ?? [];
    map.set(employeeId, assignmentPeriods(records));
  }
  return map;
}

function latestByStart(periods) {
  if (!periods.length) return null;
  return [...periods].sort((a, b) => {
    const left = a.start ? a.start.getTime() : -Infinity;
    const right = b.start ? b.start.getTime() : -Infinity;
    return left - right;
  })[periods.length - 1];
}

function sumMonths(periods, today) {
  const intervals = periods
    .filter((period) => period.start)
    .map((period) => ({
      start: period.start,
      end: period.end || today,
    }))
    .filter((interval) => interval.end && interval.end >= interval.start)
    .sort((a, b) => a.start - b.start);

  if (!intervals.length) return null;

  // Merge overlapping / contiguous records so step increments within one
  // assignment are never double-counted.
  const merged = [];
  for (const interval of intervals) {
    const previous = merged[merged.length - 1];
    if (previous && daysBetween(interval.start, previous.end) <= 1) {
      if (interval.end > previous.end) previous.end = interval.end;
    } else {
      merged.push({ ...interval });
    }
  }

  return merged.reduce(
    (total, interval) => total + ((daysBetween(interval.end, interval.start) + 1) / AVERAGE_DAYS_PER_MONTH),
    0,
  );
}

// ── POSITIONS ───────────────────────────────────────────────────────────────

/**
 * Build the plantilla position listing from the organizational-units overview,
 * attaching the current holder and salary grade from the active employee list.
 * Plantilla items that are vacant in the API still appear.
 */
export function buildPositions({ units = [], employees = [] } = {}) {
  const employeesByItem = new Map();
  for (const employee of employees) {
    // Only active personnel can be the current holder of a plantilla item.
    // Archived / trashed / deleted records keep their former item number, but
    // that item is vacant (or held by someone else) now.
    if (employee?.archived_at || employee?.trashed_at || employee?.deleted_at) continue;

    const item = normalizeItemNumber(employee?.plantilla_item_no);
    if (!item || item === "—" || employeesByItem.has(item)) continue;
    employeesByItem.set(item, employee);
  }

  const positions = [];

  for (const unit of Array.isArray(units) ? units : []) {
    for (const item of unit?.plantillaItems ?? []) {
      const itemNumber = String(item?.itemNumber ?? "").trim() || null;
      const employee = itemNumber ? employeesByItem.get(normalizeItemNumber(itemNumber)) : null;
      const title = String(item?.positionTitle ?? "").trim() || "Untitled position";
      const apiSaysOccupied = item?.status === "Occupied";
      const hasHolder = Boolean(employee || item?.personnelName || apiSaysOccupied);

      const currentHolder = employee
        ? {
            employeeId: employee.employee_id,
            fullName: formatEmployeeName(employee) || employee.full_name || `Employee #${employee.employee_id}`,
            employmentStatusName: employee.employment_status_name || null,
            placeName: employee.place_name || null,
          }
        : item?.personnelName
          ? {
              employeeId: null,
              fullName: item.personnelName,
              employmentStatusName: null,
              placeName: null,
            }
          : null;

      positions.push({
        key: `plantilla:${item?.id ?? itemNumber ?? positions.length}`,
        plantillaId: item?.id ?? null,
        itemNumber,
        positionTitle: title,
        titleKey: normalizeTitle(title),
        titleBaseKey: titleBase(title),
        salaryGrade: employee?.salary_grade ?? null,
        unitCode: unit?.code ?? null,
        operatingUnit: unit?.name ?? null,
        levelCode: item?.levelCode ?? null,
        levelName: item?.levelName ?? null,
        placeName: employee?.place_name ?? null,
        status: hasHolder ? "Occupied" : "Vacant",
        currentHolder,
      });
    }
  }

  return positions;
}

function stationAffinity(position, station) {
  const stationText = normalizeTitle(station);
  if (!stationText) return false;

  const namedTargets = [position.placeName, position.operatingUnit]
    .map(normalizeTitle)
    .filter(Boolean);

  // A station that names the unit/place (or is named by it) is a direct link.
  if (namedTargets.some((target) => target.includes(stationText) || stationText.includes(target))) {
    return true;
  }

  const stationTokens = new Set(
    stationText.split(/[^a-z0-9]+/).filter((token) => token.length >= 5 && !GENERIC_TITLE_TOKENS.has(token)),
  );
  const targetTokens = new Set(
    [...titleTokens(position.placeName), ...titleTokens(position.operatingUnit), ...namedTargets.flatMap((t) => t.split(/[^a-z0-9]+/))],
  );

  let shared = 0;
  for (const token of stationTokens) {
    if (targetTokens.has(token)) shared += 1;
  }
  return shared >= 1;
}

function holderEntry(employee, matching, position, { current = false, confidence = "title" } = {}) {
  const sorted = [...matching].sort((a, b) => {
    const left = a.start ? a.start.getTime() : Infinity;
    const right = b.start ? b.start.getTime() : Infinity;
    return left - right;
  });

  const latest = sorted[sorted.length - 1] || null;
  const starts = sorted.map((period) => period.start).filter(Boolean);
  const ends = sorted.map((period) => period.end).filter(Boolean);

  const earliestStart = starts.length
    ? new Date(Math.min(...starts.map((date) => date.getTime())))
    : null;

  // The current holder's assignment starts at the beginning of the trailing
  // contiguous block, so step increments do not reset the start date.
  let assignmentStart = earliestStart;
  if (current) {
    let chainStart = sorted[0]?.start ?? null;
    for (let index = sorted.length - 1; index > 0; index -= 1) {
      const later = sorted[index];
      const earlier = sorted[index - 1];
      if (
        earlier.end &&
        later.start &&
        daysBetween(later.start, earlier.end) !== null &&
        daysBetween(later.start, earlier.end) <= 1
      ) {
        chainStart = earlier.start || chainStart;
      } else {
        break;
      }
    }
    assignmentStart = chainStart || earliestStart;
  }

  const anyOpen = current || sorted.some((period) => !period.end);
  const latestEnd = ends.length
    ? new Date(Math.max(...ends.map((date) => date.getTime())))
    : null;

  const endIsInferred = Boolean(
    latest?.endIsInferred && latestEnd && latest?.record?.date_to == null,
  );

  return {
    employeeId: employee?.employee_id ?? null,
    employeeName:
      formatEmployeeName(employee) ||
      employee?.full_name ||
      (employee?.employee_id != null ? `Employee #${employee.employee_id}` : "Unnamed employee"),
    positionTitle: latest?.record?.designation || position.positionTitle,
    itemNumber: position.itemNumber,
    placeOfAssignment:
      latest?.record?.station ||
      employee?.place_name ||
      position.placeName ||
      null,
    operatingUnit: position.operatingUnit || null,
    startDate: assignmentStart ? toIsoDate(assignmentStart) : null,
    endDate: current || anyOpen ? null : latestEnd ? toIsoDate(latestEnd) : null,
    endIsInferred,
    status:
      latest?.record?.status ||
      (current ? position.currentHolder?.employmentStatusName : employee?.employment_status_name) ||
      null,
    isCurrent: current,
    confidence,
    serviceRecordIds: sorted
      .map((period) => period.record?.service_record_id)
      .filter((id) => id !== undefined && id !== null),
    records: sorted.map((period) => period.record),
  };
}

/**
 * Build the holder history for every position in one pass.
 *
 * Returns a Map keyed by position.key. Each value:
 *   { previousHolders, currentHolder, vacantPeriods, previousCount,
 *     hasHistory, incomplete, ambiguousTitle, unattributedCount }
 */
export function buildHistoryIndex({
  positions = [],
  employees = [],
  recordsByEmployee = {},
  now = new Date(),
} = {}) {
  const today = startOfUtcDay(now) || startOfUtcDay(new Date());
  const periodsForEmployee = periodsByEmployee(employees, recordsByEmployee);

  const titleCounts = new Map();
  for (const position of positions) {
    titleCounts.set(position.titleKey, (titleCounts.get(position.titleKey) || 0) + 1);
  }

  const index = new Map();

  for (const position of positions) {
    const ambiguousTitle = (titleCounts.get(position.titleKey) || 0) > 1;
    const currentHolderId =
      position.currentHolder?.employeeId !== undefined && position.currentHolder?.employeeId !== null
        ? String(position.currentHolder.employeeId)
        : null;

    const previousHolders = [];
    const unattributed = [];
    let currentMatching = [];

    for (const employee of employees) {
      const employeeId = String(employee?.employee_id ?? "");
      if (!employeeId) continue;

      const periods = periodsForEmployee.get(employeeId) || [];
      const matching = periods.filter((period) =>
        titlesMatch(period.record?.designation, position.positionTitle),
      );
      if (!matching.length) continue;

      if (currentHolderId && employeeId === currentHolderId) {
        currentMatching = matching;
        continue;
      }

      if (ambiguousTitle) {
        // Several plantilla items share this title. A service record cannot
        // identify which one on its own, so require the employee's recorded
        // plantilla item or a station that points at this unit/place.
        const employeeItem = normalizeItemNumber(employee?.plantilla_item_no);
        const itemMatches =
          Boolean(employeeItem && position.itemNumber) &&
          employeeItem === normalizeItemNumber(position.itemNumber);

        // When the employee's recorded plantilla item is a DIFFERENT item
        // with the same title, that item wins — station matching must not
        // copy the employee onto this one as well.
        const itemBelongsToSibling =
          Boolean(employeeItem) &&
          positions.some(
            (other) =>
              other.key !== position.key &&
              other.titleKey === position.titleKey &&
              normalizeItemNumber(other.itemNumber) === employeeItem,
          );

        const stationMatches = matching.some((period) =>
          stationAffinity(position, period.record?.station),
        );

        if (!itemMatches && (itemBelongsToSibling || !stationMatches)) {
          unattributed.push(employee);
          continue;
        }
      }

      previousHolders.push(
        holderEntry(employee, matching, position, {
          current: false,
          confidence: ambiguousTitle ? "probable" : "title",
        }),
      );
    }

    previousHolders.sort((a, b) => {
      const left = toDateValue(a.endDate)?.getTime() ?? -Infinity;
      const right = toDateValue(b.endDate)?.getTime() ?? -Infinity;
      if (left !== right) return right - left;
      return (toDateValue(b.startDate)?.getTime() ?? -Infinity) - (toDateValue(a.startDate)?.getTime() ?? -Infinity);
    });

    let currentHolder = null;
    if (position.currentHolder) {
      const currentEmployee = currentHolderId
        ? employees.find((employee) => String(employee.employee_id) === currentHolderId) || null
        : null;

      if (currentEmployee) {
        currentHolder = currentMatching.length
          ? holderEntry(currentEmployee, currentMatching, position, {
              current: true,
              confidence: "confirmed",
            })
          : {
              ...holderEntry(currentEmployee, [], position, {
                current: true,
                confidence: "confirmed",
              }),
              startDate: null,
              endDate: null,
            };
      } else {
        currentHolder = {
          employeeId: position.currentHolder.employeeId ?? null,
          employeeName: position.currentHolder.fullName,
          positionTitle: position.positionTitle,
          itemNumber: position.itemNumber,
          placeOfAssignment: position.currentHolder.placeName || position.placeName || null,
          operatingUnit: position.operatingUnit || null,
          startDate: null,
          endDate: null,
          endIsInferred: false,
          status: position.currentHolder.employmentStatusName || null,
          isCurrent: true,
          confidence: "confirmed",
          serviceRecordIds: [],
          records: [],
        };
      }
    }

    // Vacant gaps: only between assignments whose dates are recorded. A gap is
    // never invented for missing dates.
    const assignments = [...previousHolders, ...(currentHolder ? [currentHolder] : [])]
      .map((entry) => ({
        entry,
        start: toDateValue(entry.startDate),
        end: toDateValue(entry.endDate),
      }))
      .filter((assignment) => assignment.start)
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    const vacantPeriods = [];
    for (let index = 0; index < assignments.length - 1; index += 1) {
      const outgoing = assignments[index];
      const incoming = assignments[index + 1];
      if (!outgoing.end || !incoming.start) continue;
      const gap = daysBetween(incoming.start, outgoing.end);
      if (gap === null || gap <= 1) continue;
      const from = addDays(outgoing.end, 1);
      const to = addDays(incoming.start, -1);
      vacantPeriods.push({
        from: toIsoDate(from),
        to: toIsoDate(to),
        days: daysBetween(to, from) + 1,
        ongoing: false,
      });
    }

    if (!currentHolder && assignments.length) {
      const last = assignments[assignments.length - 1];
      if (last.end) {
        const from = addDays(last.end, 1);
        if (from <= today) {
          vacantPeriods.push({
            from: toIsoDate(from),
            to: toIsoDate(today),
            days: Math.max(1, (daysBetween(today, from) || 0) + 1),
            ongoing: true,
          });
        }
      }
    }

    vacantPeriods.sort((a, b) => String(a.from).localeCompare(String(b.from)));

    const incomplete = [];
    if (ambiguousTitle) {
      incomplete.push(
        "Several plantilla items share this position title. Records are attributed to this item only when the employee's plantilla assignment or station supports it.",
      );
    }
    if (unattributed.length) {
      incomplete.push(
        `${unattributed.length} service record${unattributed.length === 1 ? "" : "s"} matching this title could not be attributed to this plantilla item.`,
      );
    }
    const missingStarts = [...previousHolders, ...(currentHolder ? [currentHolder] : [])]
      .filter((entry) => !entry.startDate).length;
    if (missingStarts) {
      incomplete.push(
        `${missingStarts} holder record${missingStarts === 1 ? "" : "s"} have no recorded start date, so their tenure cannot be measured.`,
      );
    }
    if (!previousHolders.length) {
      incomplete.push(
        position.currentHolder
          ? "No previous holder could be established from the loaded service records."
          : "No holder (current or previous) could be established from the loaded service records.",
      );
    }

    index.set(position.key, {
      key: position.key,
      previousHolders,
      currentHolder,
      vacantPeriods,
      previousCount: previousHolders.length,
      hasHistory: previousHolders.length > 0,
      incomplete,
      ambiguousTitle,
      unattributedCount: unattributed.length,
    });
  }

  return index;
}

export function emptyHistory(key = null) {
  return {
    key,
    previousHolders: [],
    currentHolder: null,
    vacantPeriods: [],
    previousCount: 0,
    hasHistory: false,
    incomplete: ["No holder history is available for this position."],
    ambiguousTitle: false,
    unattributedCount: 0,
  };
}

// ── RECOMMENDATIONS ─────────────────────────────────────────────────────────

function recommendationReason(category, designation) {
  const title = designation || "an earlier designation";

  if (category === "exact") {
    return `Previously held this exact position title (${title}) in the service records.`;
  }
  if (category === "equivalent") {
    return `Previously held an equivalent position title (${title}) at a different occupational level.`;
  }
  return `Has related designation experience (${title}) sharing the position's field of work.`;
}

/**
 * Rank employees who may be suitable for a position based on service history:
 * exact title matches first, then equivalent titles, then related titles.
 * The current holder is excluded. No qualification, rating, or eligibility is
 * invented — only recorded designations and durations are used.
 */
export function buildRecommendations({
  position,
  employees = [],
  recordsByEmployee = {},
  positions = [],
  now = new Date(),
} = {}) {
  if (!position) return [];

  const today = startOfUtcDay(now) || startOfUtcDay(new Date());
  const periodsForEmployee = periodsByEmployee(employees, recordsByEmployee);
  const currentHolderId =
    position.currentHolder?.employeeId !== undefined && position.currentHolder?.employeeId !== null
      ? String(position.currentHolder.employeeId)
      : null;

  const titleCounts = new Map();
  for (const item of positions) {
    titleCounts.set(item.titleKey, (titleCounts.get(item.titleKey) || 0) + 1);
  }
  const ambiguousTitle = (titleCounts.get(position.titleKey) || 0) > 1;

  const recommendations = [];

  for (const employee of employees) {
    const employeeId = String(employee?.employee_id ?? "");
    if (!employeeId || employeeId === currentHolderId) continue;

    const periods = periodsForEmployee.get(employeeId) || [];
    if (!periods.length) continue;

    const exact = periods.filter((period) => titlesMatch(period.record?.designation, position.positionTitle));
    const equivalent = periods.filter(
      (period) =>
        !titlesMatch(period.record?.designation, position.positionTitle) &&
        titlesEquivalent(period.record?.designation, position.positionTitle),
    );
    const related = periods.filter(
      (period) =>
        !titlesMatch(period.record?.designation, position.positionTitle) &&
        !titlesEquivalent(period.record?.designation, position.positionTitle) &&
        titlesRelated(period.record?.designation, position.positionTitle),
    );

    let category = null;
    let matching = [];
    if (exact.length) {
      category = "exact";
      matching = exact;
    } else if (equivalent.length) {
      category = "equivalent";
      matching = equivalent;
    } else if (related.length) {
      category = "related";
      matching = related;
    }
    if (!category) continue;

    const latestMatch = latestByStart(matching);
    const latestAssignment = latestByStart(periods);
    const months = sumMonths(matching, today);
    const categoryMeta = RECOMMENDATION_CATEGORIES[category];

    recommendations.push({
      employeeId: employee.employee_id,
      employeeName:
        formatEmployeeName(employee) ||
        employee.full_name ||
        `Employee #${employee.employee_id}`,
      category,
      categoryLabel: categoryMeta.label,
      categoryShortLabel: categoryMeta.shortLabel,
      previousPosition: latestMatch?.record?.designation || null,
      previousOperatingUnit:
        latestMatch?.record?.station || employee.operating_unit_name || null,
      monthsRelevantExperience: months,
      relevantExperience: formatMonthSpan(months),
      lastAssignment: latestAssignment
        ? {
            designation: latestAssignment.record?.designation || null,
            station: latestAssignment.record?.station || null,
            dateFrom: latestAssignment.record?.date_from || null,
            dateFromDisplay: latestAssignment.record?.date_from
              ? formatDisplayDate(latestAssignment.record.date_from)
              : null,
          }
        : null,
      reason: recommendationReason(category, latestMatch?.record?.designation),
      matchBasis: ambiguousTitle
        ? "Matched by position title; several plantilla items share this title."
        : "Matched by position title from service records.",
      serviceRecordIds: matching
        .map((period) => period.record?.service_record_id)
        .filter((id) => id !== undefined && id !== null),
    });
  }

  recommendations.sort((a, b) => {
    const order =
      (RECOMMENDATION_CATEGORIES[a.category]?.order ?? 9) -
      (RECOMMENDATION_CATEGORIES[b.category]?.order ?? 9);
    if (order !== 0) return order;

    const left = Number.isFinite(a.monthsRelevantExperience) ? a.monthsRelevantExperience : -1;
    const right = Number.isFinite(b.monthsRelevantExperience) ? b.monthsRelevantExperience : -1;
    if (left !== right) return right - left;

    return a.employeeName.localeCompare(b.employeeName, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });

  return recommendations;
}
