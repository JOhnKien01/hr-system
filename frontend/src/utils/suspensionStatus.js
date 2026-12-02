// Single source of truth for a suspension's display status.
//
// `personnel_suspension` carries suspension_start / suspension_end, `status`
// (ACTIVE / SERVED / LIFTED, persisted by the backend), `removed_on` (the date
// the suspension stopped applying), `removed_at` (soft removal) and
// `removal_action` (COMPLETED or LIFTED, recorded when the row is removed).
// A terminal stored status is authoritative; anything else is derived from the
// dates, never guessed:
//   stored status SERVED / LIFTED     -> that value
//   removed_at + action LIFTED       -> Lifted (ended early)
//   removed_at (any other action)    -> Served (term completed normally)
//   no start date                    -> No Record (incomplete legacy row)
//   start date after today           -> Pending (regardless of an end date)
//   no end date, or today <= end     -> Active
//   end date before today            -> Served
//
// A suspension is shared by the Suspension tab and the Service Record table
// (the mirrored entry is linked by `suspension_id` / `service_record_id`), so
// both views read the status through these helpers and cannot disagree.

import { philippineToday } from "./contractExpiration.js";

export const SUSPENSION_STATUS = {
  ACTIVE: "Active",
  PENDING: "Pending",
  SERVED: "Served",
  LIFTED: "Lifted",
  UNKNOWN: "No Record",
};

export function getSuspensionStart(row) {
  return row?.start_date || row?.startDate || row?.from_date || row?.fromDate || "";
}

export function getSuspensionEnd(row) {
  return row?.end_date || row?.endDate || row?.to_date || row?.toDate || "";
}

export function isSuspensionRemoved(row) {
  return Boolean(row?.removed_at);
}

// `todayKey` is a "YYYY-MM-DD" string in Philippine time; the dates returned
// by the API are already formatted the same way, so string comparison avoids
// timezone drift.
export function getSuspensionStatus(row, todayKey = philippineToday()) {
  // A terminal state recorded by the backend (the hourly suspension-end sweep
  // or the manual removal route) wins: one stored value, shown unchanged by
  // both the Suspension tab and the Service Record.
  const persisted = String(row?.status || "").toUpperCase();
  if (persisted === "LIFTED") return SUSPENSION_STATUS.LIFTED;
  if (persisted === "SERVED") return SUSPENSION_STATUS.SERVED;

  if (isSuspensionRemoved(row)) {
    // Legacy rows have no recorded action; do not infer one from dates.
    return String(row?.removal_action || "").toUpperCase() === "LIFTED"
      ? SUSPENSION_STATUS.LIFTED
      : SUSPENSION_STATUS.SERVED;
  }

  const start = getSuspensionStart(row);
  const end = getSuspensionEnd(row);

  if (!start) return SUSPENSION_STATUS.UNKNOWN;

  const first = String(start).slice(0, 10);
  const last = end ? String(end).slice(0, 10) : "";

  if (first > todayKey) return SUSPENSION_STATUS.PENDING;
  if (!last) return SUSPENSION_STATUS.ACTIVE;
  if (todayKey <= last) return SUSPENSION_STATUS.ACTIVE;

  return SUSPENSION_STATUS.SERVED;
}

// Suspension duration: complete calendar months from start to end, plus the
// remaining elapsed days after the last full month. Month arithmetic uses UTC
// date parts so Philippine date strings ("YYYY-MM-DD") never shift.
export function formatSuspensionDuration(start, end) {
  if (!start || !end) return "";
  const [sy, sm, sd] = String(start).slice(0, 10).split("-").map(Number);
  const [ey, em, ed] = String(end).slice(0, 10).split("-").map(Number);
  if (![sy, sm, sd, ey, em, ed].every(Number.isFinite)) return "";
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  if (endUtc < startUtc) return "";

  let months = (ey * 12 + em) - (sy * 12 + sm);
  const anchor = new Date(startUtc);
  anchor.setUTCMonth(anchor.getUTCMonth() + months);
  if (anchor.getTime() > endUtc) {
    months -= 1;
    anchor.setUTCMonth(anchor.getUTCMonth() + months);
  }
  const days = Math.round((endUtc - anchor.getTime()) / 86400000);
  const parts = [];
  if (months > 0) parts.push(`${months} month${months === 1 ? "" : "s"}`);
  if (days > 0) parts.push(`${days} day${days === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" and ") : "0 days";
}

// CSS modifier suffix, e.g. "No Record" -> "no-record".
export function suspensionStatusClass(status) {
  return String(status || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Maps each suspension to the service-record entry it mirrors.
 *
 * The reliable relationship is `service_record_id`, which the backend stores
 * on the suspension row (created or adopted by the sync engine); derived rows
 * point at the legacy entry they were read from. Names and dates are never
 * used for matching. Multiple suspensions per employee are preserved because
 * every suspension has its own key.
 */
export function suspensionStatusByServiceRecord(rows, todayKey = philippineToday()) {
  const map = {};
  if (!Array.isArray(rows)) return map;

  for (const row of rows) {
    if (!row || row.service_record_id === null || row.service_record_id === undefined) {
      continue;
    }
    map[String(row.service_record_id)] = getSuspensionStatus(row, todayKey);
  }

  return map;
}
