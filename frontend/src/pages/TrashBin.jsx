import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Search, Sparkles, X } from "lucide-react";

import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import EmployeeTable from "../components/EmployeeTable";
import ArchiveConfirmDialog from "../components/ArchiveConfirmDialog";
import TrashCleanupDialog from "../components/TrashCleanupDialog";

import {
  getTrashedEmployees,
  restoreEmployee,
  purgeEmployee,
  purgeTrash,
} from "../api/recordStateApi";

import "../styles/pages/Archive.css";

// ==============================================
// COLUMNS — mirrors the Archive employee table,
// plus a Date Trashed column via the variant.
// ==============================================

const trashColumns = [
  {
    key: "plantilla_item_no",
    label: "Plantilla Item Number",
  },
  {
    key: "position_title",
    label: "Position Title",
  },
  {
    key: "full_name",
    label: "Full Name",
  },
  {
    key: "operating_unit_name",
    label: "Operating Unit",
  },
  {
    key: "place_name",
    label: "Place of Assignment",
  },
];

export default function TrashBin() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");

  const [recordToRestore, setRecordToRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const [recordToPurge, setRecordToPurge] = useState(null);
  const [purging, setPurging] = useState(false);

  // Bulk cleanup (empty all / older than N days / custom date)
  const [showCleanupDialog, setShowCleanupDialog] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);

  const [result, setResult] = useState(null);

  // Load trashed employees from the database.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getTrashedEmployees();
        if (!cancelled) {
          setRecords(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleRecords = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    if (!searchValue) return records;

    return records.filter(
      (record) =>
        record.full_name?.toLowerCase().includes(searchValue) ||
        record.plantilla_item_no?.toLowerCase().includes(searchValue) ||
        record.position_title?.toLowerCase().includes(searchValue),
    );
  }, [records, search]);

  // ── RESTORE — Trash → Active (returns to the Employees page) ──
  const confirmRestore = async () => {
    if (!recordToRestore) return;
    setRestoring(true);

    try {
      await restoreEmployee(recordToRestore.employee_id, "trash");

      setRecords((current) =>
        current.filter(
          (record) =>
            String(record.employee_id) !==
            String(recordToRestore.employee_id),
        ),
      );

      setRecordToRestore(null);
      setResult({
        title: "Record Restored",
        message: `${recordToRestore.full_name || "The record"} has been returned to the active list.`,
      });
    } catch (err) {
      alert(`Failed to restore: ${err.message}`);
    } finally {
      setRestoring(false);
    }
  };

  // ── PURGE — Trash → gone forever. The type-to-confirm dialog makes this
  // deliberate: the record AND its service history are removed for good. ──
  const confirmPurge = async () => {
    if (!recordToPurge) return;
    setPurging(true);

    try {
      await purgeEmployee(recordToPurge.employee_id);

      setRecords((current) =>
        current.filter(
          (record) =>
            String(record.employee_id) !== String(recordToPurge.employee_id),
        ),
      );

      setRecordToPurge(null);
      setResult({
        title: "Record Permanently Deleted",
        message: `${recordToPurge.full_name || "The record"} and all related records have been permanently deleted.`,
      });
    } catch (err) {
      alert(`Failed to permanently delete: ${err.message}`);
    } finally {
      setPurging(false);
    }
  };

  // ── BULK CLEANUP — empty all / older than N days / before custom date.
  // The dialog already previewed the count and required typing "delete";
  // afterwards the whole list is reloaded from the server. ──
  const confirmCleanup = async (scope) => {
    setCleaningUp(true);

    try {
      const data = await purgeTrash(scope);

      setShowCleanupDialog(false);
      setResult({
        title: "Trash Bin Cleaned",
        message:
          data.purged > 0
            ? `${data.purged} ${data.purged === 1 ? "record was" : "records were"} permanently deleted.`
            : "No matching records to delete.",
      });

      // Reload from the server so counts, filters, and search all reset
      // against the new Trash Bin contents.
      setLoading(true);
      const fresh = await getTrashedEmployees();
      setRecords(fresh);
    } catch (err) {
      alert(`Cleanup failed: ${err.message}`);
    } finally {
      setCleaningUp(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Trash Bin | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="archive-page-shell">
        {/* =================================================
            PAGE HEADER
        ================================================= */}

        <div className="archive-page-header">
          <h1 className="archive-page-title">
            <span>Trash Bin</span>

            <span className="archive-total-number">{records.length}</span>
          </h1>

          <p className="archive-page-description">
            Deleted records waiting for restoration or permanent deletion.
            Records here are excluded from all active and archived lists.
          </p>

          {records.length > 0 && (
            <button
              type="button"
              className="trash-cleanup-open-btn"
              onClick={() => setShowCleanupDialog(true)}
              title="Permanently delete records by age or clear the whole bin"
            >
              <Sparkles size={15} />
              Clean up
            </button>
          )}
        </div>

        {/* =================================================
            TOOLBAR
        ================================================= */}

        <div className="archive-toolbar">
          <div className="archive-search-wrap">
            <Search size={16} className="archive-search-icon" />

            <input
              type="text"
              className="archive-search"
              placeholder="Search by name or item number"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {search && (
              <button
                type="button"
                className="archive-search-clear"
                aria-label="Clear search"
                onClick={() => setSearch("")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* =================================================
            TABLE
        ================================================= */}

        {error ? (
          <p className="no-data" style={{ padding: 24 }}>
            Failed to load trash bin: {error}
          </p>
        ) : (
          <EmployeeTable
            columns={trashColumns}
            data={visibleRecords}
            loading={loading}
            emptyMessage={
              search
                ? "No trashed records match your search."
                : "Trash Bin is empty."
            }
            variant="archive"
            onRestore={(record) => setRecordToRestore(record)}
            onDelete={(record) => setRecordToPurge(record)}
            deleteLabel="Delete forever"
          />
        )}
      </div>

      {/* =====================================================
          RESTORE CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={Boolean(recordToRestore)}
        title="Restore this record?"
        message={
          recordToRestore
            ? `${recordToRestore.full_name || "This record"} will be returned to the active employee list.`
            : ""
        }
        confirmLabel="Restore"
        cancelLabel="Cancel"
        danger={false}
        busy={restoring}
        onConfirm={confirmRestore}
        onCancel={() => setRecordToRestore(null)}
      />

      {/* =====================================================
          PERMANENT DELETE — type-to-confirm (irreversible)
      ===================================================== */}

      <ArchiveConfirmDialog
        open={Boolean(recordToPurge)}
        count={1}
        itemLabel="employee record"
        itemLabelPlural="employee records"
        title={
          recordToPurge
            ? `Permanently delete ${recordToPurge.full_name ?? "employee"}?`
            : ""
        }
        bodyText={
          recordToPurge
            ? `You're about to permanently delete ${recordToPurge.full_name} and all their service, contract, contact, and eligibility records. This cannot be undone.`
            : ""
        }
        confirmWord="delete"
        confirmLabel="Delete Forever"
        busyLabel="Deleting…"
        busy={purging}
        onConfirm={confirmPurge}
        onCancel={() => setRecordToPurge(null)}
      />

      {/* =====================================================
          RESULT
      ===================================================== */}

      <SuccessModal
        open={Boolean(result)}
        title={result?.title || ""}
        message={result?.message || ""}
        autoCloseMs={2500}
        onClose={() => setResult(null)}
      />

      {/* =====================================================
          BULK CLEANUP — empty all / older than N days / custom
          date, with a live count preview and type-to-confirm.
      ===================================================== */}

      {showCleanupDialog && (
        <TrashCleanupDialog
          busy={cleaningUp}
          onConfirm={confirmCleanup}
          onCancel={() => setShowCleanupDialog(false)}
        />
      )}
    </>
  );
}
