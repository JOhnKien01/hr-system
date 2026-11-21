// Single source of truth for a suspension's display status.
//
// The backend stores no status column: `personnel_suspension` carries
// suspension_start / suspension_end plus `removed_at` (soft removal). The
// business rule is therefore derived, never inferred from a single date:
//   removed_at set                  -> Removed (no longer a suspension)
//   no start date                   -> No Record (incomplete legacy row)
//   start date after today          -> Upcoming (regardless of an end date)
//   no end date, or today <= end    -> Ongoing
//   end date before today           -> Completed
//
// A suspension is shared by the Suspension tab and the Service Record table
// (the mirrored entry is linked by `suspension_id` / `service_record_id`), so
// both views read the status through these helpers and cannot disagree.

import { philippineToday } from "./contractExpiration.js";

export const SUSPENSION_STATUS = {
  REMOVED: "Removed",
  UPCOMING: "Upcoming",
  ONGOING: "Ongoing",
  COMPLETED: "Completed",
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
  if (isSuspensionRemoved(row)) return SUSPENSION_STATUS.REMOVED;

  const start = getSuspensionStart(row);
  const end = getSuspensionEnd(row);

  if (!start) return SUSPENSION_STATUS.UNKNOWN;

  const first = String(start).slice(0, 10);
  const last = end ? String(end).slice(0, 10) : "";

  if (first > todayKey) return SUSPENSION_STATUS.UPCOMING;
  if (!last) return SUSPENSION_STATUS.ONGOING;
  if (todayKey <= last) return SUSPENSION_STATUS.ONGOING;

  return SUSPENSION_STATUS.COMPLETED;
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
