/**
 * Frontend archive store.
 *
 * Archiving is a two-part flow:
 *   1. The existing soft-delete API call removes the record from the
 *      active list (backend untouched).
 *   2. A snapshot of the record is written here so the Archive page can
 *      display it and so an administrator can "restore" it later.
 *
 * Records are keyed by archive type ("employee" | "contract") and stored
 * in localStorage under a single key. Restoring simply removes the
 * snapshot from the store — the underlying data was never destroyed by
 * the soft delete, so the record remains recoverable.
 */

const STORAGE_KEY = "hr-system:archive";

export const ARCHIVE_TYPES = {
  EMPLOYEE: "employee",
  CONTRACT: "contract",
};

function readStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage full or unavailable — archiving still succeeds on the
    // backend side, we just can't snapshot for the Archive page.
  }
}

/**
 * Save a snapshot of an archived record.
 * @param {string} archiveType  One of ARCHIVE_TYPES.
 * @param {object} snapshot     Plain-object copy of the record as it was
 *                              before archiving (id included).
 */
export function addArchivedRecord(archiveType, snapshot) {
  if (!archiveType || !snapshot) return;

  const store = readStore();
  const list = Array.isArray(store[archiveType]) ? store[archiveType] : [];

  const recordId = String(snapshot.employee_id ?? "");

  // Replace any existing snapshot for the same record so re-archiving
  // (archive → restore → archive again) refreshes the entry instead of
  // creating duplicates.
  const filtered = list.filter(
    (record) => String(record.employee_id ?? "") !== recordId,
  );

  filtered.push({
    ...snapshot,
    archived_at: new Date().toISOString(),
  });

  store[archiveType] = filtered;
  writeStore(store);
}

/**
 * All archived records across every type, each tagged with its type.
 * @returns {Array<object>}
 */
export function getArchivedRecords() {
  const store = readStore();

  return Object.entries(store).flatMap(([archiveType, list]) =>
    (Array.isArray(list) ? list : []).map((record) => ({
      ...record,
      archive_type: archiveType,
    })),
  );
}

/**
 * Remove a record's snapshot (restore).
 * @param {string} archiveType
 * @param {string|number} employeeId
 */
export function removeArchivedRecord(archiveType, employeeId) {
  const store = readStore();
  const list = Array.isArray(store[archiveType]) ? store[archiveType] : [];

  store[archiveType] = list.filter(
    (record) => String(record.employee_id ?? "") !== String(employeeId),
  );

  writeStore(store);
}

/**
 * True when the record currently has a snapshot in the archive.
 */
export function isArchived(archiveType, employeeId) {
  const store = readStore();
  const list = Array.isArray(store[archiveType]) ? store[archiveType] : [];

  return list.some(
    (record) => String(record.employee_id ?? "") === String(employeeId),
  );
}

/* =========================================================
 * RESTORED RECORDS
 *
 * The backend only supports soft-deleting (deleted_at = NOW());
 * there is no un-delete endpoint, so a "restored" record can't
 * come back from the database. Instead, the full snapshot is
 * moved to a restored list, and pages that list active records
 * merge these snapshots back into their tables so the record
 * reappears alongside the live data.
 * ========================================================= */

const RESTORED_STORAGE_KEY = "hr-system:restored";

function readRestored() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RESTORED_STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeRestored(store) {
  try {
    localStorage.setItem(RESTORED_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage unavailable — restore still removes the archive entry.
  }
}

/**
 * Move a snapshot from the archive to the restored list so active
 * pages can put the record back into their tables.
 * @param {string} archiveType  One of ARCHIVE_TYPES.
 * @param {object} snapshot     The archived record being restored.
 */
export function addRestoredRecord(archiveType, snapshot) {
  if (!archiveType || !snapshot) return;

  const store = readRestored();
  const list = Array.isArray(store[archiveType]) ? store[archiveType] : [];
  const recordId = String(snapshot.employee_id ?? "");

  const filtered = list.filter(
    (record) => String(record.employee_id ?? "") !== recordId,
  );

  filtered.push(snapshot);

  store[archiveType] = filtered;
  writeRestored(store);
}

/**
 * Restored snapshots for one archive type, in insertion order.
 * @param {string} archiveType
 * @returns {Array<object>}
 */
export function getRestoredRecords(archiveType) {
  const store = readRestored();
  const list = Array.isArray(store[archiveType]) ? store[archiveType] : [];

  return list;
}

/**
 * Remove a restored snapshot — used when the record is archived
 * again after a restore, so it doesn't appear in two places.
 * @param {string} archiveType
 * @param {string|number} employeeId
 */
export function removeRestoredRecord(archiveType, employeeId) {
  const store = readRestored();
  const list = Array.isArray(store[archiveType]) ? store[archiveType] : [];

  store[archiveType] = list.filter(
    (record) => String(record.employee_id ?? "") !== String(employeeId),
  );

  writeRestored(store);
}
