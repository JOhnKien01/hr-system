import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, RotateCcw, Search, X } from "lucide-react";

import ArchiveConfirmDialog from "../components/ArchiveConfirmDialog";
import BulkActionBar from "../components/BulkActionBar";
import RestoreConflictDialog from "../components/RestoreConflictDialog";
import SuccessModal from "../components/SuccessModal";
import EmployeeTable from "../components/EmployeeTable";
import ContractServiceTable from "../components/ContractofServiceTable";
import LoadStateMessage from "../components/LoadStateMessage";
import SortDropdown from "../components/SortDropdown";

import { restoreErrorPayload, getArchivedEmployees, restoreEmployee, restoreArchivedBulk } from "../api/recordStateApi";
import { getArchivedContracts } from "../api/contractApi";
import {
  nextSortConfig,
  sortDirectionConfig,
  sortRecords,
} from "../utils/tableSort";

import "../styles/pages/Archive.css";

const TABS = [
  {
    key: "employee",
    label: "Employees",
    icon: Building2,
  },
  {
    key: "contract",
    label: "Contract of Service/Job Order",
    icon: Briefcase,
  },
];

export default function ArchivePage() {
  const [activeTab, setActiveTab] = useState("employee");

  const [search, setSearch] = useState("");
  const [sortConfig, setSortConfig] = useState({
    key: null,
    direction: "asc",
  });

  // Bump to re-fetch both lists from the server (after restore).
  const [refreshKey, setRefreshKey] = useState(0);

  // ── DB-backed archived employees (official records) ──
  const [dbEmployees, setDbEmployees] = useState([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [dbError, setDbError] = useState(null);

  // ── DB-backed archived contracts ──
  const [dbContracts, setDbContracts] = useState([]);
  const [contractLoading, setContractLoading] = useState(true);
  const [contractError, setContractError] = useState(null);

  // Single restore target
  const [recordToRestore, setRecordToRestore] = useState(null);

  // Batch restore selection state (employee tab only)
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [selectedContractIds, setSelectedContractIds] = useState(new Set());
  const [batchRestoring, setBatchRestoring] = useState(false);
  // Bulk restore asks for confirmation before touching any record.
  const [showBulkRestoreDialog, setShowBulkRestoreDialog] = useState(false);

  const [restoreResult, setRestoreResult] = useState(null);
  // Failed restore shown in the styled validation dialog (never alert()).
  const [restoreError, setRestoreError] = useState(null);

  const isEmployeeTab = activeTab === "employee";

  const handleSort = (columnKey) => {
    setSortConfig((previous) => nextSortConfig(previous, columnKey));
  };

  const handleSortKeyChange = (key) => {
    setSortConfig((previous) => ({
      key: key || null,
      direction: previous.key === key ? previous.direction : "asc",
    }));
  };

  const handleSortDirToggle = () => {
    setSortConfig((previous) => sortDirectionConfig(previous, "full_name"));
  };

  // Selection helpers
  const handleToggleSelect = (employeeId) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  };

  const handleToggleSelectAll = (selectAll) => {
    if (selectAll) {
      const allVisible = visibleRecords.map((r) => r.employee_id);
      setSelectedIds(new Set(allVisible));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleToggleContractSelect = (contractId) => {
    setSelectedContractIds((current) => {
      const next = new Set(current);
      if (next.has(contractId)) next.delete(contractId);
      else next.add(contractId);
      return next;
    });
  };

  const handleToggleContractSelectAll = (selectAll) => {
    setSelectedContractIds(
      selectAll ? new Set(sortedRecords.map((record) => record.employee_id)) : new Set(),
    );
  };

  const hasSelection = selectedIds.size > 0;

  // Load archived employees from the database.
  const loadArchivedEmployees = useCallback(async () => {
    // Defer so setState isn't synchronous with the effect call stack.
    await Promise.resolve();

    setDbLoading(true);

    try {
      const data = await getArchivedEmployees();
      setDbEmployees(data);
      setDbError(null);
    } catch (err) {
      setDbError(err.message);
    } finally {
      setDbLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadArchivedEmployees();
  }, [loadArchivedEmployees, refreshKey]);

  // Load archived contracts from the database.
  const loadArchivedContracts = useCallback(async () => {
    // Defer so setState isn't synchronous with the effect call stack.
    await Promise.resolve();

    setContractLoading(true);

    try {
      const data = await getArchivedContracts();
      setDbContracts(data);
      setContractError(null);
    } catch (err) {
      setContractError(err.message);
    } finally {
      setContractLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadArchivedContracts();
  }, [loadArchivedContracts, refreshKey]);

  // Each tab feeds its own table shape from its own endpoint.
  const records = isEmployeeTab ? dbEmployees : dbContracts;
  const loading = isEmployeeTab ? dbLoading : contractLoading;

  const counts = {
    employee: dbEmployees.length,
    contract: dbContracts.length,
  };

  // The page already owns this manual memoization; keep it explicit while
  // adding the independent sort memo below.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const visibleRecords = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    return records.filter((record) => {
      if (!searchValue) return true;

      return (
        record.full_name?.toLowerCase().includes(searchValue) ||
        record.plantilla_item_no?.toLowerCase().includes(searchValue) ||
        record.position_title?.toLowerCase().includes(searchValue) ||
        record.employment_status_name?.toLowerCase().includes(searchValue)
      );
    });
  }, [records, search]);

  // ── BATCH RESTORE — Archive → Active (multiple records, employee tab only) ──
  // Records whose plantilla item is already occupied are skipped by the
  // backend (skipped: [{ full_name, reason }]) and stay in the archive list.
  const skippedNote = (result) => {
    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
    if (!skipped.length) return "";
    return ` ${skipped.length} ${skipped.length === 1 ? "record" : "records"} could not be restored: ${skipped
      .map((s) => `${s.full_name ? `${s.full_name}: ` : ""}${s.reason}`)
      .join("\n")}`;
  };

  const RESTORE_CONFLICT_NOTE =
    "The employee remains in the archive and no changes were applied. Resolve the plantilla assignment conflict before attempting restoration again.";

  const confirmBatchRestore = async () => {
    if (!hasSelection || !isEmployeeTab) return;
    setBatchRestoring(true);

    try {
      const ids = Array.from(selectedIds);
      const result = await restoreArchivedBulk(ids);

      // Refresh both lists from server for consistent state.
      setSelectedIds(new Set());
      setRefreshKey((k) => k + 1);
      setRestoreResult(`${result?.restored ?? ids.length} ${result?.restored === 1 ? "record was" : "records were"} returned to the active list.${skippedNote(result)}`);
    } catch (err) {
      setRestoreError(restoreErrorPayload(err, RESTORE_CONFLICT_NOTE));
    } finally {
      setBatchRestoring(false);
    }
  };

  const confirmContractBatchRestore = async () => {
    const ids = Array.from(selectedContractIds);
    if (!ids.length || isEmployeeTab) return;

    setBatchRestoring(true);
    try {
      const result = await restoreArchivedBulk(ids);
      setSelectedContractIds(new Set());
      setRefreshKey((k) => k + 1);
      setRestoreResult(`${result?.restored ?? ids.length} ${result?.restored === 1 ? "record was" : "records were"} returned to the active list.${skippedNote(result)}`);
    } catch (err) {
      setRestoreError(restoreErrorPayload(err, RESTORE_CONFLICT_NOTE));
    } finally {
      setBatchRestoring(false);
    }
  };

  // ── BULK RESTORE CONFIRMATION — same restore handlers as before, but the
  // dialog now stands between the toolbar button and the API call. ──
  const bulkRestoreCount = isEmployeeTab ? selectedIds.size : selectedContractIds.size;

  const handleBulkRestoreConfirm = async () => {
    if (isEmployeeTab) await confirmBatchRestore();
    else await confirmContractBatchRestore();
    // Both handlers swallow their own errors (alert) and flip `batchRestoring`
    // off, so closing here can never fire the same restore twice.
    setShowBulkRestoreDialog(false);
  };

  // ── RESTORE — both tabs flip the server-side state back to Active. ──
  const confirmRestore = async () => {
    if (!recordToRestore) return;

    const target = recordToRestore;

    try {
      await restoreEmployee(target.employee_id, "archive");

      // Refresh both lists from server for consistent state.
      setRefreshKey((k) => k + 1);

      setRecordToRestore(null);
      setRestoreResult(`${target.full_name || "The record"} has been returned to the active list.`);
    } catch (err) {
      setRecordToRestore(null);
      setRestoreResult(null);
      setRestoreError(restoreErrorPayload(err, RESTORE_CONFLICT_NOTE));
    }
  };

  // ==============================================
  // EMPLOYEE TABLE COLUMNS
  //
  // Same columns as the Employees page (which feeds
  // EmployeeTable), minus the select column — the
  // archive table is read-only except for Restore.
  // ==============================================

  const employeeColumns = [
    {
      key: "plantilla_item_no",
      label: "Plantilla Item Number",
      sortable: true,
    },

    {
      key: "position_title",
      label: "Position Title",
      sortable: true,
    },

    {
      key: "full_name",
      label: "Full Name",
      sortable: true,
    },

    {
      key: "operating_unit_name",
      label: "Operating Unit",
      sortable: true,
    },

    {
      key: "place_name",
      label: "Place of Assignment",
      sortable: true,
    },
  ];

  const sortOptions = isEmployeeTab
    ? [
        ...employeeColumns.map(({ key, label }) => ({ value: key, label })),
        { value: "archived_at", label: "Date Archived" },
      ]
    : [
        { value: "full_name", label: "Employee Name" },
        { value: "employment_status_name", label: "Contract Type" },
        { value: "engagement_date", label: "Date Hired" },
        { value: "separation_date", label: "Date of Separation" },
        { value: "archived_at", label: "Date Archived" },
      ];

  const sortedRecords = useMemo(
    () => sortRecords(visibleRecords, sortConfig),
    [visibleRecords, sortConfig],
  );

  return (
    <>
      <Helmet>
        <title>Archive | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="archive-page-shell">
        {/* =================================================
            PAGE HEADER
        ================================================= */}

        <div className="archive-page-header">
          <h1 className="archive-page-title">
            <span>Archive</span>

            <span className="archive-total-number">{records.length}</span>
          </h1>

          <p className="archive-page-description">
            Records removed from the active lists but preserved as historical
            data. Restoring a record returns it to its original page.
          </p>
        </div>

        {/* =================================================
            TABS
        ================================================= */}

        <div className="archive-tabs" role="tablist">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;

            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`archive-tab${isActive ? " active" : ""}`}
                onClick={() => {
                  if (tab.key !== activeTab) {
                    setSelectedIds(new Set());
                    setSelectedContractIds(new Set());
                  }
                  setActiveTab(tab.key);
                  setSearch("");
                  setSortConfig({ key: null, direction: "asc" });
                }}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
                <span className="archive-tab-count">{counts[tab.key]}</span>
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
              placeholder={
                isEmployeeTab
                  ? "Search by name or item number"
                  : "Search by name"
              }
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

          {/* Bulk actions live ONLY in the floating bottom bar below —
              never duplicated beside the search field. */}

          <SortDropdown
            options={sortOptions}
            sortConfig={sortConfig}
            onSortKeyChange={handleSortKeyChange}
            onSortDirToggle={handleSortDirToggle}
          />
          <BulkActionBar
            open={isEmployeeTab && hasSelection}
            count={selectedIds.size}
            itemLabel="archived record"
            itemLabelPlural="archived records"
            onClear={() => setSelectedIds(new Set())}
            busy={batchRestoring}
            actions={[
              {
                icon: RotateCcw,
                label: "Restore",
                className: "bulk-bar-archive-btn",
                onClick: () => setShowBulkRestoreDialog(true),
              },
            ]}
          />
          <BulkActionBar
            open={!isEmployeeTab && selectedContractIds.size > 0}
            count={selectedContractIds.size}
            itemLabel="archived contract"
            itemLabelPlural="archived contracts"
            onClear={() => setSelectedContractIds(new Set())}
            busy={batchRestoring}
            actions={[
              {
                icon: RotateCcw,
                label: "Restore",
                className: "bulk-bar-archive-btn",
                onClick: () => setShowBulkRestoreDialog(true),
              },
            ]}
          />
        </div>

        {/* =================================================
            TABLES — both tabs are database-backed. The Employee
            tab reuses the Employees table with the archive
            variant; the Contract tab reuses the Contract of
            Service table with the same variant.
        ================================================= */}

        {isEmployeeTab ? (
          dbError ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load archived employees"
              detail={dbError}
            />
          ) : (
            <EmployeeTable
              columns={employeeColumns}
              data={sortedRecords}
              loading={dbLoading}
              emptyMessage={
                search
                  ? "No archived records match your search."
                  : "No archived records yet."
              }
              variant="archive"
              onRestore={(record) => setRecordToRestore(record)}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
              showSelection={true}
              sortConfig={sortConfig}
              onSort={handleSort}
            />
          )
        ) : contractError ? (
          <LoadStateMessage
            variant="error"
            title="Couldn't load archived contracts"
            detail={contractError}
          />
        ) : (
          <ContractServiceTable
            data={sortedRecords}
            loading={loading}
            emptyMessage={
              search
                ? "No archived records match your search."
                : "No archived records yet."
            }
            variant="archive"
            selectedIds={selectedContractIds}
            onToggleSelect={handleToggleContractSelect}
            onToggleSelectAll={handleToggleContractSelectAll}
            onRestore={(record) => setRecordToRestore(record)}
            sortConfig={sortConfig}
            onSort={handleSort}
          />
        )}
      </div>

      {/* =====================================================
          RESTORE CONFIRMATION (single)
      ===================================================== */}

      <ArchiveConfirmDialog
        open={Boolean(recordToRestore)}
        count={1}
        itemLabel="employee record"
        itemLabelPlural="employee records"
        title="Restore this record?"
        bodyText={
          recordToRestore
            ? `${recordToRestore.full_name || "This record"} will be returned to the active list.`
            : ""
        }
        confirmWord="restore"
        confirmLabel="Restore"
        busyLabel="Restoring…"
        actionType="restore"
        busy={false}
        personName={recordToRestore?.full_name}
        personLabel="Employee"
        onConfirm={confirmRestore}
        onCancel={() => setRecordToRestore(null)}
      />

      {/* =====================================================
          RESTORE CONFIRMATION (bulk) — same component and
          type-to-confirm pattern as the single restore above,
          so bulk actions can never fire without confirmation.
      ===================================================== */}

      <ArchiveConfirmDialog
        open={showBulkRestoreDialog}
        count={bulkRestoreCount}
        itemLabel="archived record"
        itemLabelPlural="archived records"
        title={
          bulkRestoreCount === 1
            ? "Restore this record?"
            : `Restore these ${bulkRestoreCount} records?`
        }
        bodyText={
          `The ${bulkRestoreCount} selected ${
            bulkRestoreCount === 1 ? "record" : "records"
          } will be returned to their appropriate active lists.`
        }
        confirmWord="restore"
        confirmLabel="Confirm Restore"
        badgeLabel="RESTORE"
        busyLabel="Restoring…"
        actionType="restore"
        busy={batchRestoring}
        onConfirm={handleBulkRestoreConfirm}
        onCancel={() => setShowBulkRestoreDialog(false)}
      />

      {/* =====================================================
          RESTORE RESULT
      ===================================================== */}

      <SuccessModal
        open={Boolean(restoreResult)}
        title="Record Restored"
        message={restoreResult || ""}
        autoCloseMs={2000}
        onClose={() => setRestoreResult(null)}
      />

      {/* =====================================================
          RESTORE VALIDATION — blocked restoration (plantilla
          conflict or any other restore failure). Styled dialog;
          browser-native popups are never used here.
      ===================================================== */}

      <RestoreConflictDialog
        open={Boolean(restoreError)}
        title={restoreError?.conflict ? "Unable to Restore Personnel" : "Restore Failed"}
        message={restoreError?.message || ""}
        details={restoreError?.details || []}
        note={restoreError?.note || null}
        onClose={() => setRestoreError(null)}
      />
    </>
  );
}
