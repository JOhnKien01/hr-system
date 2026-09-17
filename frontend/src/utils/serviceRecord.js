/**
 * Reusable helpers that derive display values from an employee's
 * service-record history.
 *
 * These values are computed purely from the existing service-record rows —
 * they are never persisted to the database. Keep this logic in one place so
 * every component shows the same empty states and promotion rules.
 */

import { formatDisplayDate } from "./date";

export const NO_SERVICE_RECORD = "No service record yet";
export const NO_PROMOTIONS_SINCE_HIRE = "No promotions since hire";

/**
 * @param {*} value
 * @returns {boolean} true if value is one of the shared empty-state messages
 */
export function isEmptyStateText(value) {
  return value === NO_SERVICE_RECORD || value === NO_PROMOTIONS_SINCE_HIRE;
}

/**
 * Resolve how an employee's Employment Status should be displayed.
 *
 * Employment status lives on the service record, so an employee with no
 * service record has no status at all — display "No service record yet"
 * instead of the generic placeholder.
 *
 * @param {string|null|undefined} statusName resolved employment status name
 * @param {boolean} hasServiceRecords whether the employee has any service record
 * @returns {string|null} display text, or null when the value is simply missing
 */
export function getEmploymentStatusDisplay(statusName, hasServiceRecords) {
  if (!hasServiceRecords) return NO_SERVICE_RECORD;
  return statusName || null;
}

function toTime(value) {
  if (!value) return 0;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

// Matches the backend ORDER BY (earliest date_from first, oldest id first) so
// the first row is always the employee's Original Appointment.
function sortRecords(records) {
  return [...records].sort((a, b) => {
    const byDate = toTime(a.date_from) - toTime(b.date_from);
    if (byDate !== 0) return byDate;
    return Number(a.service_record_id || 0) - Number(b.service_record_id || 0);
  });
}

/**
 * Derive the employee's Original Appointment and Last Promotion display values
 * from their service records.
 *
 * Rules:
 * - No service records            → both fields show "No service record yet".
 * - Original Appointment          → the record explicitly flagged
 *                                   (is_original_appointment); falls back to
 *                                   the earliest record when none is flagged
 *                                   (legacy data). Casual/contract rows before
 *                                   the flagged row are prior service, not the
 *                                   Original Appointment.
 * - Last Promotion                → the most recent record's date ("No
 *                                   promotions since hire" when only one).
 *
 * Both dates are plain readable dates (e.g. "September 17, 2026") via the
 * shared formatDisplayDate() formatter.
 *
 * @param {Array<object>|null|undefined} records service-record history rows
 * @returns {object} { hasServiceRecords, hasPromotion, originalAppointment,
 *                     lastPromotion, originalDate, lastPromotionDate }
 */
export function getAppointmentSummary(records) {
  const list = Array.isArray(records) ? sortRecords(records) : [];

  if (list.length === 0) {
    return {
      hasServiceRecords: false,
      hasPromotion: false,
      originalAppointment: NO_SERVICE_RECORD,
      lastPromotion: NO_SERVICE_RECORD,
      originalDate: null,
      lastPromotionDate: null,
    };
  }

  const original = list.find((record) => Boolean(Number(record.is_original_appointment))) || list[0];

  if (list.length === 1) {
    return {
      hasServiceRecords: true,
      hasPromotion: false,
      originalAppointment: formatDisplayDate(original.date_from),
      lastPromotion: NO_PROMOTIONS_SINCE_HIRE,
      originalDate: original.date_from || null,
      lastPromotionDate: null,
    };
  }

  const mostRecentPromotion = list[list.length - 1];

  return {
    hasServiceRecords: true,
    hasPromotion: true,
    originalAppointment: formatDisplayDate(original.date_from),
    lastPromotion: formatDisplayDate(mostRecentPromotion.date_from),
    originalDate: original.date_from || null,
    lastPromotionDate: mostRecentPromotion.date_from || null,
  };
}