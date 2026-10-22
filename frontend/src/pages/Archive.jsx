import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, RotateCcw, Search, X, Trash2 } from "lucide-react";

import ArchiveConfirmDialog from "../components/ArchiveConfirmDialog";
import BulkActionBar from "../components/BulkActionBar";
import ConfirmDialog from "../components/ConfirmDialog";
import RestoreConflictDialog from "../components/RestoreConflictDialog";
import SuccessModal from "../components/SuccessModal";
import EmployeeTable from "../components/EmployeeTable";
import ContractServiceTable from "../components/ContractofServiceTable";
import LoadStateMessage from "../components/LoadStateMessage";
import SortDropdown from "../components/SortDropdown";

import { restoreErrorPayload, getArchivedEmployees, restoreEmployee, restoreArchivedBulk, trashEmployee, trashEmployeesBulk, friendlyTrashError } from "../api/recordStateApi";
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
  // Title paired with the success message ("Record Restored" vs "Moved to Trash").
  const [resultTitle, setResultTitle] = useState("Record Restored");
  // Failed restore shown in the styled validation dialog (never alert()).
  const [restoreError, setRestoreError] = useState(null);

  // Row action: move ONE archived record to the Trash Bin. Deliberately
  // separate from the bulk selection state below, so the row button never
  // acts on whatever happens to be checked.
  const [recordToTrash, setRecordToTrash] = useState(null);
  const [trashingRow, setTrashingRow] = useState(false);

  // Bulk "Move to Trash" for the currently selected records, tab-aware.
  const [showBulkTrashDialog, setShowBulkTrashDialog] = useState(false);
  const [bulkTrashing, setBulkTrashing] = useState(false);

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
      setResultTitle("Record Restored");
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
      setResultTitle("Record Restored");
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

  // ── BULK MOVE TO TRASH — Archive → Trash Bin for the selected records.
  // Per-tab selection is independent, and the row action never reads it. ──
  const bulkTrashCount = bulkRestoreCount;
  const bulkTrashIds = isEmployeeTab
    ? Array.from(selectedIds)
    : Array.from(selectedContractIds);

  const handleBulkTrashConfirm = async () => {
    if (!bulkTrashIds.length) {
      setShowBulkTrashDialog(false);
      return;
    }
    setBulkTrashing(true);

    try {
      const result = await trashEmployeesBulk(bulkTrashIds);

      // The server tells us exactly which ids moved; anything it skipped
      // stays selected so the user can retry it.
      const moved = new Set(result?.ids || bulkTrashIds);
      const stillSelected = new Set(bulkTrashIds.filter((id) => !moved.has(id)));

      if (isEmployeeTab) setSelectedIds(stillSelected);
      else setSelectedContractIds(stillSelected);

      setRefreshKey((k) => k + 1);
      setShowBulkTrashDialog(false);
      setResultTitle("Moved to Trash");
      setRestoreResult(
        `${result?.trashed ?? moved.size} ${
          (result?.trashed ?? moved.size) === 1 ? "record was" : "records were"
        } moved to the Trash Bin.`,
      );
    } catch (err) {
      setShowBulkTrashDialog(false);
      setRestoreError({
        conflict: false,
        message: friendlyTrashError(err),
        details: [],
        note: null,
        title: "Move to Trash Failed",
      });
    } finally {
      setBulkTrashing(false);
    }
  };

  // ── MOVE TO TRASH (single row) — confirmation dialog gates the API call;
  // the record leaves Archive and reappears in the Trash Bin list. ──
  const confirmTrash = async () => {
    if (!recordToTrash) return;

    const target = recordToTrash;
    setTrashingRow(true);

    try {
      await trashEmployee(target.employee_id);

      // Drop it from the archive list right away and refresh both lists for
      // a consistent server-side state. Only this record is affected.
      setRefreshKey((k) => k + 1);
      setRecordToTrash(null);
      setResultTitle("Moved to Trash");
      setRestoreResult(`${target.full_name || "The record"} has been moved to the Trash Bin.`);
    } catch (err) {
      // Keep the record visible on failure — no optimistic removal.
      setRecordToTrash(null);
      setRestoreError({
        conflict: false,
        message: friendlyTrashError(err),
        details: [],
        note: null,
        title: "Move to Trash Failed",
      });
    } finally {
      setTrashingRow(false);
    }
  };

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
      setResultTitle("Record Restored");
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

  const sortedRecords = sortRecords(visibleRecords, sortConfig);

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
            busy={batchRestoring || bulkTrashing}
            actions={[
              {
                icon: RotateCcw,
                label: "Restore",
                className: "bulk-bar-archive-btn",
                onClick: () => setShowBulkRestoreDialog(true),
              },
              {
                icon: Trash2,
                label: "Move to Trash",
                className: "bulk-bar-destructive",
                onClick: () => setShowBulkTrashDialog(true),
              },
            ]}
          />
          <BulkActionBar
            open={!isEmployeeTab && selectedContractIds.size > 0}
            count={selectedContractIds.size}
            itemLabel="archived contract"
            itemLabelPlural="archived contracts"
            onClear={() => setSelectedContractIds(new Set())}
            busy={batchRestoring || bulkTrashing}
            actions={[
              {
                icon: RotateCcw,
                label: "Restore",
                className: "bulk-bar-archive-btn",
                onClick: () => setShowBulkRestoreDialog(true),
              },
              {
                icon: Trash2,
                label: "Move to Trash",
                className: "bulk-bar-destructive",
                onClick: () => setShowBulkTrashDialog(true),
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
              onDelete={(record) => setRecordToTrash(record)}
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
            onDelete={(record) => setRecordToTrash(record)}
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
          MOVE TO TRASH — single row. Confirms before the API call;
          the record then leaves Archive and shows in the Trash Bin.
      ===================================================== */}

      <ConfirmDialog
        open={Boolean(recordToTrash)}
        title="Move record to Trash?"
        message={
          recordToTrash
            ? "Are you sure you want to move this archived record to Trash Bin? You can manage the record from Trash Bin afterward."
            : ""
        }
        confirmLabel="Move to Trash"
        cancelLabel="Cancel"
        danger
        busy={trashingRow}
        onConfirm={confirmTrash}
        onCancel={() => setRecordToTrash(null)}
      />

      {/* =====================================================
          MOVE TO TRASH — bulk. Same type-to-confirm pattern as
          the bulk restore, so a multi-record action can never
          fire by accident. Affects only the selected records.
      ===================================================== */}

      <ArchiveConfirmDialog
        open={showBulkTrashDialog}
        count={bulkTrashCount}
        itemLabel="archived record"
        itemLabelPlural="archived records"
        title={
          bulkTrashCount === 1
            ? "Move record to Trash?"
            : `Move these ${bulkTrashCount} records to Trash?`
        }
        bodyText={`The ${bulkTrashCount} selected ${
          bulkTrashCount === 1 ? "record" : "records"
        } will leave Archive and appear in the Trash Bin, where you can manage them afterward.`}
        confirmWord="trash"
        confirmLabel="Move to Trash"
        badgeLabel="TRASH"
        busyLabel="Moving to Trash…"
        actionType="delete"
        busy={bulkTrashing}
        onConfirm={handleBulkTrashConfirm}
        onCancel={() => setShowBulkTrashDialog(false)}
      />

      {/* =====================================================
          RESTORE RESULT
      ===================================================== */}

      <SuccessModal
        open={Boolean(restoreResult)}
        title={resultTitle}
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
        title={restoreError?.conflict ? "Unable to Restore Personnel" : (restoreError?.title || "Restore Failed")}
        message={restoreError?.message || ""}
        details={restoreError?.details || []}
        note={restoreError?.note || null}
        onClose={() => setRestoreError(null)}
      />
    </>
  );
}
