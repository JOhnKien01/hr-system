import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, Search, Sparkles, Trash2, X } from "lucide-react";

import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import EmployeeTable from "../components/EmployeeTable";
import ContractServiceTable from "../components/ContractofServiceTable";
import ArchiveConfirmDialog from "../components/ArchiveConfirmDialog";
import TrashCleanupDialog from "../components/TrashCleanupDialog";

import {
  getTrashedEmployees,
  restoreEmployee,
  purgeEmployee,
  purgeTrash,
} from "../api/recordStateApi";
import {
  getTrashedContracts,
} from "../api/contractApi";

import "../styles/pages/Archive.css";

const TABS = [
  {
    key: "employee",
    label: "Employees",
    icon: Building2,
  },
  {
    key: "contract",
    label: "Contract of Service",
    icon: Briefcase,
  },
];

// ===============================================
// COLUMNS — mirrors the Archive employee table,
// plus a Date Trashed column via the variant.
// ===============================================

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
  const [activeTab, setActiveTab] = useState("employee");

  const [search, setSearch] = useState("");

  // ── DB-backed trashed employees ──
  const [employeeRecords, setEmployeeRecords] = useState([]);
  const [employeeLoading, setEmployeeLoading] = useState(true);
  const [employeeError, setEmployeeError] = useState(null);

  // ── DB-backed trashed contracts ──
  const [contractRecords, setContractRecords] = useState([]);
  const [contractLoading, setContractLoading] = useState(true);
  const [contractError, setContractError] = useState(null);

  const [recordToRestore, setRecordToRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const [recordToPurge, setRecordToPurge] = useState(null);
  const [purging, setPurging] = useState(false);

  // Bulk cleanup (empty all / older than N days / custom date)
  const [showCleanupDialog, setShowCleanupDialog] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);

  const [result, setResult] = useState(null);

  const isEmployeeTab = activeTab === "employee";

  // Load trashed employees from the database.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getTrashedEmployees();
        if (!cancelled) {
          setEmployeeRecords(data);
          setEmployeeError(null);
        }
      } catch (err) {
        if (!cancelled) setEmployeeError(err.message);
      } finally {
        if (!cancelled) setEmployeeLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load trashed contracts from the database.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getTrashedContracts();
        if (!cancelled) {
          setContractRecords(data);
          setContractError(null);
        }
      } catch (err) {
        if (!cancelled) setContractError(err.message);
      } finally {
        if (!cancelled) setContractLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Each tab reads its own list; the count in the header follows.
  const records = isEmployeeTab ? employeeRecords : contractRecords;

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

  // Remove a restored/purged record from whichever tab list it came from.
  const removeFromList = (employeeId) => {
    const matcher = (record) =>
      String(record.employee_id) === String(employeeId);

    if (isEmployeeTab) {
      setEmployeeRecords((current) => current.filter((r) => !matcher(r)));
    } else {
      setContractRecords((current) => current.filter((r) => !matcher(r)));
    }
  };

  // ── RESTORE — Trash → Active (returns to its original page) ──
  const confirmRestore = async () => {
    if (!recordToRestore) return;
    setRestoring(true);

    try {
      await restoreEmployee(recordToRestore.employee_id, "trash");

      removeFromList(recordToRestore.employee_id);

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

      removeFromList(recordToPurge.employee_id);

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
  // afterwards both lists are reloaded from the server. ──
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

      // Reload both lists so counts and tabs reflect the new contents.
      setEmployeeLoading(true);
      setContractLoading(true);
      const [employees, contracts] = await Promise.all([
        getTrashedEmployees(),
        getTrashedContracts(),
      ]);
      setEmployeeRecords(employees);
      setContractRecords(contracts);
    } catch (err) {
      alert(`Cleanup failed: ${err.message}`);
    } finally {
      setCleaningUp(false);
      setEmployeeLoading(false);
      setContractLoading(false);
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
            TABS
        ================================================= */}

        <div className="archive-tabs" role="tablist">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            const count =
              tab.key === "employee"
                ? employeeRecords.length
                : contractRecords.length;

            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`archive-tab${isActive ? " active" : ""}`}
                onClick={() => {
                  setActiveTab(tab.key);
                  setSearch("");
                }}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
                <span className="archive-tab-count">{count}</span>
              </button>
            );
          })}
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
            TABLES — both tabs are database-backed with the
            trash variants (Date Trashed column + Restore and
            Delete-forever actions).
        ================================================= */}

        {isEmployeeTab ? (
          employeeError ? (
            <p className="no-data" style={{ padding: 24 }}>
              Failed to load trash bin: {employeeError}
            </p>
          ) : (
            <EmployeeTable
              columns={trashColumns}
              data={visibleRecords}
              loading={employeeLoading}
              emptyMessage={
                search
                  ? "No trashed records match your search."
                  : "Trash Bin is empty."
              }
              variant="trash"
              onRestore={(record) => setRecordToRestore(record)}
              onDelete={(record) => setRecordToPurge(record)}
              deleteLabel="Delete forever"
            />
          )
        ) : contractError ? (
          <p className="no-data" style={{ padding: 24 }}>
            Failed to load trash bin: {contractError}
          </p>
        ) : (
          <ContractServiceTable
            data={visibleRecords}
            loading={contractLoading}
            emptyMessage={
              search
                ? "No trashed records match your search."
                : "Trash Bin is empty."
            }
            variant="trash"
            onRestore={(record) => setRecordToRestore(record)}
            onDelete={(record) => setRecordToPurge(record)}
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
            ? `${recordToRestore.full_name || "This record"} will be returned to the active list.`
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
        itemLabel="record"
        itemLabelPlural="records"
        title={
          recordToPurge
            ? `Permanently delete ${recordToPurge.full_name ?? "record"}?`
            : ""
        }
        bodyText={
          recordToPurge
            ? `You're about to permanently delete ${recordToPurge.full_name} and all their related records. This cannot be undone.`
            : ""
        }
        confirmWord="delete"
        confirmLabel="Delete Forever"
        busyLabel="Deleting…"
        icon={Trash2}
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
