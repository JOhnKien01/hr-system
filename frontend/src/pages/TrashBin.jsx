import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import usePermission from "../hooks/usePermission";
import { useLocation } from "react-router-dom";
import { useRegisterRefresh } from "../context/RefreshContext";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, RotateCcw, Sparkles, Trash2 } from "lucide-react";

import EmployeeTable from "../components/employees/EmployeeTable";
import SearchBar from "../components/ui/SearchBar";
import ContractServiceTable from "../components/contracts/ContractofServiceTable";
import PreviousAssignmentCell from "../components/ui/PreviousAssignmentCell";
import ArchiveConfirmDialog from "../components/archive/ArchiveConfirmDialog";
import BulkActionBar from "../components/ui/BulkActionBar";
import RestoreConflictDialog from "../components/archive/RestoreConflictDialog";
import TrashCleanupDialog from "../components/archive/TrashCleanupDialog";
import SecurityPasscodeConfirmDialog from "../components/auth/SecurityPasscodeConfirmDialog";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import SortDropdown from "../components/ui/SortDropdown";
import ExportMenu from "../components/ui/ExportMenu";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";
import { showError, showInfo, showSuccess, showWarning } from "../utils/toast";

import {
  getTrashedEmployees,
  restoreEmployee,
  purgeEmployee,
  purgeTrash,
  purgeTrashSelected,
  restoreTrashBulk,
  restoreErrorPayload,
} from "../api/recordStateApi";
import {
  getTrashedContracts,
} from "../api/contractApi";
import { nextSortConfig, sortDirectionConfig } from "../utils/tableSort";
import {
  TRASHED_CONTRACT_COLUMNS,
  TRASHED_EMPLOYEE_COLUMNS,
  buildRecordListRows,
  exportRecordListsPDF,
  recordListFileName,
} from "../utils/recordListExport";

import "../styles/pages/Archive.css";

// What the PDF export can cover: one trashed list, or both in one file.
const EXPORT_SCOPES = {
  employee: {
    title: "Export Trashed Employees",
    documentTitle: "Trashed Employees",
    stem: "trashed-employees",
  },
  contract: {
    title: "Export Trashed Contract of Service / Job Order",
    documentTitle: "Trashed Contract of Service / Job Order",
    stem: "trashed-contracts",
  },
  both: {
    title: "Export All Trashed Records",
    documentTitle: "Trashed Records",
    stem: "trashed-records",
  },
};

// Both lists are paged. The search box and the column sort are sent to the
// server, which applies them to the whole trashed set — never to the rows
// that happen to be loaded.
const LIST_PAGE_SIZE = 50;

const TABS = [
  {
    key: "employee",
    label: "Plantilla Employees",
    icon: Building2,
  },
  {
    key: "contract",
    label: "Contract of Service/Job Order",
    icon: Briefcase,
  },
];

// ===============================================
// COLUMNS — mirrors the Archive employee table,
// plus a Date Trashed column via the variant.
// Same order as the Employees page: name first.
// ===============================================

const trashColumns = [
  {
    key: "full_name",
    label: "Employee Name",
    sortable: true,
  },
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
    key: "operating_unit_name",
    label: "Operating Unit",
    sortable: true,
  },
  {
    key: "place_name",
    label: "Place of Assignment",
    sortable: true,
  },
  {
    key: "plantilla_status",
    label: "Previous Assignment",
    sortable: true,
    render: (row) => (
      <PreviousAssignmentCell
        date={row.trashed_at || row.deleted_at}
        dateLabel="Date moved to Trash Bin"
        status={row.plantilla_status}
        label={row.plantilla_status_label}
        reason={row.plantilla_status_reason}
      />
    ),
  },
];

export default function TrashBin() {
  const location = useLocation();
  // Returning from a contract profile restores this tab and list state.
  const restored = location.state?.listState || {};

  const [activeTab, setActiveTab] = useState(restored.activeTab ?? "employee");

  const [search, setSearch] = useState(restored.search ?? "");
  const [sortConfig, setSortConfig] = useState(
    restored.sortConfig ?? { key: null, direction: "asc" },
  );

  // Bump to re-fetch both lists from the server (after restore/purge).
  const [refreshKey, setRefreshKey] = useState(0);

  // ── DB-backed trashed employees ──
  const [employeeRecords, setEmployeeRecords] = useState([]);
  const [employeeLoading, setEmployeeLoading] = useState(true);
  const [employeeError, setEmployeeError] = useState(null);
  const [employeeTotal, setEmployeeTotal] = useState(0);
  const [employeeLoadingMore, setEmployeeLoadingMore] = useState(false);

  // ── DB-backed trashed contracts ──
  const [contractRecords, setContractRecords] = useState([]);
  const [contractLoading, setContractLoading] = useState(true);
  const [contractError, setContractError] = useState(null);
  const [contractTotal, setContractTotal] = useState(0);
  const [contractLoadingMore, setContractLoadingMore] = useState(false);

  // The toolbar term is debounced before it reaches the server.
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const [recordToRestore, setRecordToRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const [recordToPurge, setRecordToPurge] = useState(null);
  const [purging, setPurging] = useState(false);

  // Bulk restore selection state
  const [selectedIds, setSelectedIds] = useState(new Set());
  const canRestoreTrash = usePermission("employees", "restore");
  const canPurgeTrash = usePermission("employees", "delete");
  const [selectedContractIds, setSelectedContractIds] = useState(new Set());
  const [batchRestoring, setBatchRestoring] = useState(false);
  // Bulk restore asks for confirmation before touching any record.
  const [showBulkRestoreDialog, setShowBulkRestoreDialog] = useState(false);
  const [batchPurging, setBatchPurging] = useState(false);
  const [showBulkPurgeDialog, setShowBulkPurgeDialog] = useState(false);

  // Bulk cleanup (empty all / older than N days / custom date)
  const [showCleanupDialog, setShowCleanupDialog] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);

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

  // Responses can arrive out of order (a search change while "Load more" is in
  // flight), so only the newest request may write to its list.
  const employeeRequestSeq = useRef(0);
  const contractRequestSeq = useRef(0);

  // Set after the first answer of each list. Later refetches use it to decide
  // the quiet mode: an empty list keeps its table too, so sorting or filtering
  // it does not show the page loader again.
  const trashedEmployeeLoadedRef = useRef(false);
  const trashedContractLoadedRef = useRef(false);

  // Load one page of trashed employees; `append` fetches the next one.
  // `quiet` refetches without flipping the loading flag, so a sort or search
  // change keeps the rows on screen and the table does not flash "Loading".
  const fetchTrashedEmployees = useCallback(
    async ({ offset, append, quiet = false }) => {
      const seq = ++employeeRequestSeq.current;
      if (append) setEmployeeLoadingMore(true);
      else if (!quiet) setEmployeeLoading(true);

      try {
        const data = await getTrashedEmployees({
          offset,
          limit: LIST_PAGE_SIZE,
          q: debouncedSearch,
          sort: sortConfig.key,
          dir: sortConfig.direction,
        });
        if (seq !== employeeRequestSeq.current) return;
        // The first answer is in: later refetches must not flash the loader,
        // even when the list is empty.
        trashedEmployeeLoadedRef.current = true;
        setEmployeeRecords((current) => (append ? [...current, ...data] : data));
        setEmployeeTotal(Number(data.total) || 0);
        setEmployeeError(null);
      } catch (err) {
        // A stale failure must not replace the list a newer request filled.
        if (seq !== employeeRequestSeq.current) return;
        // A failed "Load more" must not wipe the rows already shown.
        if (append) showWarning(err.message, { key: "trash-more" });
        else setEmployeeError(err.message);
      } finally {
        if (seq === employeeRequestSeq.current) {
          if (append) setEmployeeLoadingMore(false);
          else if (!quiet) setEmployeeLoading(false);
        }
      }
    },
    [debouncedSearch, sortConfig.key, sortConfig.direction],
  );

  useEffect(() => {
    fetchTrashedEmployees({
      offset: 0,
      append: false,
      quiet: trashedEmployeeLoadedRef.current,
    });
  }, [fetchTrashedEmployees, refreshKey]);

  const loadMoreEmployees = () => {
    if (employeeLoadingMore) return;
    fetchTrashedEmployees({ offset: employeeRecords.length, append: true });
  };

  // Load one page of trashed contracts; `append` fetches the next one.
  const fetchTrashedContracts = useCallback(
    async ({ offset, append, quiet = false }) => {
      const seq = ++contractRequestSeq.current;
      if (append) setContractLoadingMore(true);
      else if (!quiet) setContractLoading(true);

      try {
        const data = await getTrashedContracts({
          offset,
          limit: LIST_PAGE_SIZE,
          q: debouncedSearch,
          sort: sortConfig.key,
          dir: sortConfig.direction,
        });
        if (seq !== contractRequestSeq.current) return;
        trashedContractLoadedRef.current = true;
        setContractRecords((current) => (append ? [...current, ...data] : data));
        setContractTotal(Number(data.total) || 0);
        setContractError(null);
      } catch (err) {
        if (seq !== contractRequestSeq.current) return;
        if (append) showWarning(err.message, { key: "trash-more" });
        else setContractError(err.message);
      } finally {
        if (seq === contractRequestSeq.current) {
          if (append) setContractLoadingMore(false);
          else if (!quiet) setContractLoading(false);
        }
      }
    },
    [debouncedSearch, sortConfig.key, sortConfig.direction],
  );

  useEffect(() => {
    fetchTrashedContracts({
      offset: 0,
      append: false,
      quiet: trashedContractLoadedRef.current,
    });
  }, [fetchTrashedContracts, refreshKey]);

  useRegisterRefresh("trash", useCallback(() => setRefreshKey((n) => n + 1), []));

  const loadMoreContracts = () => {
    if (contractLoadingMore) return;
    fetchTrashedContracts({ offset: contractRecords.length, append: true });
  };

  // Each tab reads its own list; the counts in the header follow.
  const records = isEmployeeTab ? employeeRecords : contractRecords;
  const total = isEmployeeTab ? employeeTotal : contractTotal;
  const loadingMore = isEmployeeTab ? employeeLoadingMore : contractLoadingMore;
  const hasMore = records.length < total;

  // The server already applied the search and the ordering, so the tables
  // render the response as-is.
  const visibleRecords = records;

  const sortOptions = isEmployeeTab
    ? [
        ...trashColumns.map(({ key, label }) => ({ value: key, label })),
        { value: "trashed_at", label: "Date Trashed" },
      ]
    : [
        { value: "full_name", label: "Employee Name" },
        { value: "employment_status_name", label: "Contract Type" },
        { value: "engagement_date", label: "Date Hired" },
        { value: "separation_date", label: "Date of Separation" },
        { value: "trashed_at", label: "Date Trashed" },
      ];

  const sortedRecords = records;

  // ── EXPORT — the file covers the trashed employees, the trashed
  // contracts, or both, each list on its own page. ──
  const [exportPreview, setExportPreview] = useState(null);

  const employeeExportRecords = employeeRecords;
  const contractExportRecords = contractRecords;

  const exportReports = useMemo(() => {
    if (!exportPreview) return [];

    const reports = [];

    if (exportPreview.scope !== "contract") {
      reports.push({
        title: "Trashed Employees",
        columns: TRASHED_EMPLOYEE_COLUMNS,
        records: employeeExportRecords,
      });
    }

    if (exportPreview.scope !== "employee") {
      reports.push({
        title: "Trashed Contract of Service / Job Order",
        columns: TRASHED_CONTRACT_COLUMNS,
        records: contractExportRecords,
        pageBreakBefore: exportPreview.scope === "both",
      });
    }

    return reports;
  }, [exportPreview, employeeExportRecords, contractExportRecords]);

  // The document is rebuilt when the records it prints change — not when the
  // page merely re-renders.
  const exportPreviewKey = useMemo(
    () =>
      JSON.stringify(
        exportReports.map((report) =>
          buildRecordListRows(report.columns, report.records),
        ),
      ),
    [exportReports],
  );

  const exportFileName = exportPreview
    ? recordListFileName(exportPreview.stem, "pdf")
    : "trashed-records.pdf";

  const buildExportPdf = () =>
    exportRecordListsPDF(exportReports, {
      title: exportPreview?.documentTitle,
      fileName: exportFileName,
      save: false,
    });

  const downloadExportPdf = async () => {
    const blob = await exportRecordListsPDF(exportReports, {
      title: exportPreview?.documentTitle,
      fileName: exportFileName,
    });
    if (!blob) return null;


    return blob;
  };

  const employeeExportCount = employeeExportRecords.length;
  const contractExportCount = contractExportRecords.length;

  const exportCategories = [
    {
      id: "employee",
      label: "Trashed Employees",
      description:
        employeeExportCount > 0
          ? `${employeeExportCount} trashed ${
              employeeExportCount === 1 ? "employee" : "employees"
            } in view`
          : "No trashed employees to export",
      disabled: employeeExportCount === 0,
      onClick: () => setExportPreview({ scope: "employee", ...EXPORT_SCOPES.employee }),
    },
    {
      id: "contract",
      label: "Trashed Contract of Service / Job Order",
      description:
        contractExportCount > 0
          ? `${contractExportCount} trashed ${
              contractExportCount === 1 ? "contract" : "contracts"
            } in view`
          : "No trashed contracts to export",
      disabled: contractExportCount === 0,
      onClick: () => setExportPreview({ scope: "contract", ...EXPORT_SCOPES.contract }),
    },
    {
      id: "both",
      label: "All Trashed Records",
      description:
        employeeExportCount + contractExportCount > 0
          ? "Employees and contracts, each list on its own page"
          : "Nothing trashed to export",
      disabled: employeeExportCount + contractExportCount === 0,
      onClick: () => setExportPreview({ scope: "both", ...EXPORT_SCOPES.both }),
    },
  ];

  // ── BATCH RESTORE — Trash → Active (multiple records) ──
  // Records whose plantilla item is already occupied are skipped by the backend.
  const RESTORE_CONFLICT_NOTE =
    "The record remains in the Trash Bin and no changes were applied. Resolve the plantilla assignment conflict before attempting restoration again.";

  const confirmBatchRestore = async () => {
    if (!hasSelection || !isEmployeeTab) return;
    setBatchRestoring(true);

    try {
      const ids = Array.from(selectedIds);
      const result = await restoreTrashBulk(ids);

      // Refresh both lists from server for consistent state.
      setSelectedIds(new Set());
      setRefreshKey((k) => k + 1);
      const restored = result?.restored ?? ids.length;
      const skipped = Array.isArray(result?.skipped) ? result.skipped.length : 0;
      if (skipped > 0) {
        showWarning(
          `${restored} ${restored === 1 ? "record restored" : "records restored"}; ${skipped} could not be restored.`,
          { key: "restore" },
        );
      } else {
        showSuccess(`${restored} ${restored === 1 ? "record" : "records"} restored successfully.`, {
          key: "restore",
        });
      }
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
      const result = await restoreTrashBulk(ids);
      setSelectedContractIds(new Set());
      setRefreshKey((k) => k + 1);
      const restored = result?.restored ?? ids.length;
      const skipped = Array.isArray(result?.skipped) ? result.skipped.length : 0;
      if (skipped > 0) {
        showWarning(
          `${restored} ${restored === 1 ? "record restored" : "records restored"}; ${skipped} could not be restored.`,
          { key: "restore" },
        );
      } else {
        showSuccess(`${restored} ${restored === 1 ? "record" : "records"} restored successfully.`, {
          key: "restore",
        });
      }
    } catch (err) {
      setRestoreError(restoreErrorPayload(err, RESTORE_CONFLICT_NOTE));
    } finally {
      setBatchRestoring(false);
    }
  };

  // ── BULK RESTORE CONFIRMATION — same restore handlers as before, but the
  // dialog now stands between the toolbar button and the API call. ──
  const bulkRestoreCount = isEmployeeTab ? selectedIds.size : selectedContractIds.size;
  const bulkPurgeCount = isEmployeeTab ? selectedIds.size : selectedContractIds.size;

  // Names for the bulk-delete confirmation, read from the full tab list so a
  // filtered search never hides who is about to be deleted.
  const bulkPurgeNames = (isEmployeeTab ? employeeRecords : contractRecords)
    .filter((record) =>
      (isEmployeeTab ? selectedIds : selectedContractIds).has(record.employee_id),
    )
    .map((record) => record.full_name)
    .filter(Boolean);

  const handleBulkRestoreConfirm = async () => {
    if (isEmployeeTab) await confirmBatchRestore();
    else await confirmContractBatchRestore();
    // Both handlers swallow their own errors (alert) and flip `batchRestoring`
    // off, so closing here can never fire the same restore twice.
    setShowBulkRestoreDialog(false);
  };

  // Bulk delete is gated by the Security Passcode, which the dialog verifies
  // against the server before this request runs.
  const confirmBulkPurge = async (passcode) => {
    const ids = Array.from(isEmployeeTab ? selectedIds : selectedContractIds);
    if (!ids.length) return;

    setBatchPurging(true);
    try {
      // The passcode is re-verified by the server before it deletes anything.
      const result = await purgeTrashSelected(ids, passcode);
      if (isEmployeeTab) setSelectedIds(new Set());
      else setSelectedContractIds(new Set());
      setShowBulkPurgeDialog(false);
      setRefreshKey((key) => key + 1);
      showSuccess(
        `${result.purged} ${result.purged === 1 ? "record" : "records"} and related service data permanently deleted.`,
        { key: "trash-purge" },
      );
    } catch (err) {
      // 400/401/423 are actionable answers the dialog renders in place (bad or
      // missing passcode, or a lockout); anything else becomes a toast.
      if (err?.status === 400 || err?.status === 401 || err?.status === 423) throw err;
      const message = "Could not permanently delete the selected records. Please try again.";
      showError(message, { key: "trash-purge" });
      throw new Error(message, { cause: err });
    } finally {
      setBatchPurging(false);
    }
  };

  // ── RESTORE — Trash → Active (returns to its original page) ──
  const confirmRestore = async () => {
    if (!recordToRestore) return;
    setRestoring(true);

    try {
      await restoreEmployee(recordToRestore.employee_id, "trash");

      // Refresh both lists from server for consistent state.
      setRefreshKey((k) => k + 1);

      setRecordToRestore(null);
      showSuccess("Record restored to the active list.", { key: "restore" });
    } catch (err) {
      setRestoreError(restoreErrorPayload(err, RESTORE_CONFLICT_NOTE));
    } finally {
      setRestoring(false);
    }
  };

  // ── PURGE — Trash → gone forever. The Security Passcode is verified on the
  // server before this request; the server performs the delete. ──
  const confirmPurge = async (passcode) => {
    if (!recordToPurge) return;
    setPurging(true);

    try {
      // The passcode is re-verified by the server before it deletes anything.
      await purgeEmployee(recordToPurge.employee_id, passcode);

      // Refresh both lists from server for consistent state.
      setRefreshKey((k) => k + 1);

      setRecordToPurge(null);
      showSuccess("Record and related service data permanently deleted.", { key: "trash-purge" });
    } catch (err) {
      if (err?.status === 400 || err?.status === 401 || err?.status === 423) throw err;
      const message = "Could not permanently delete the record. Please try again.";
      showError(message, { key: "trash-purge" });
      throw new Error(message, { cause: err });
    } finally {
      setPurging(false);
    }
  };

  // ── BULK CLEANUP — empty all / older than N days / before custom date.
  // The dialog previews the count and verifies the Security Passcode; the
  // server receives the scope payload. Afterwards both lists are reloaded. ──
  const confirmCleanup = async (scope, passcode) => {
    setCleaningUp(true);

    try {
      // The passcode is re-verified by the server before it deletes anything.
      const data = await purgeTrash(scope, passcode);

      setShowCleanupDialog(false);
      // Refresh both lists from server for consistent state.
      setRefreshKey((k) => k + 1);
      if (data.purged > 0) {
        showSuccess(
          `${data.purged} ${data.purged === 1 ? "record" : "records"} permanently deleted.`,
          { key: "trash-cleanup" },
        );
      } else {
        showInfo("No matching records were found to delete.", { key: "trash-cleanup" });
      }
    } catch (err) {
      // The dialog stays open for actionable 400/401/423 responses; anything
      // else uses the page's usual error toast and a generic inline error.
      if (err?.status === 400 || err?.status === 401 || err?.status === 423) throw err;
      const message = "Could not permanently delete the matching Trash Bin records. Please try again.";
      showError(message, { key: "trash-cleanup" });
      throw new Error(message, { cause: err });
    } finally {
      setCleaningUp(false);
    }
  };

  // Both tabs share one flag: whichever list is visible decides whether the
  // page's data-dependent actions are safe to show.
  const loading = isEmployeeTab ? employeeLoading : contractLoading;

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

            <span className="archive-total-number">
              {employeeTotal + contractTotal}
            </span>
          </h1>

          <div className="header-actions">
            {!loading && (
              <ExportMenu label="Export PDF" categories={exportCategories} />
            )}
            {!loading && records.length > 0 && (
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
                ? employeeTotal
                : contractTotal;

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
                <span className="archive-tab-count">{count}</span>
              </button>
            );
          })}
        </div>

        {/* =================================================
            TOOLBAR
        ================================================= */}

        <div className="archive-toolbar search-filter-row">
          <SearchBar
            placeholder="Search by name or item number"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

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
            itemLabel="trashed record"
            itemLabelPlural="trashed records"
            onClear={() => setSelectedIds(new Set())}
            busy={batchRestoring || batchPurging}
            actions={[
              {
                icon: RotateCcw,
                label: "Restore",
                className: "bulk-bar-archive-btn",
                onClick: () => setShowBulkRestoreDialog(true),
                disabled: !canRestoreTrash,
              },
              {
                icon: Trash2,
                label: "Delete",
                className: "bulk-bar-destructive",
                onClick: () => setShowBulkPurgeDialog(true),
                disabled: !canPurgeTrash,
              },
            ]}
          />
          <BulkActionBar
            open={!isEmployeeTab && selectedContractIds.size > 0}
            count={selectedContractIds.size}
            itemLabel="trashed contract"
            itemLabelPlural="trashed contracts"
            onClear={() => setSelectedContractIds(new Set())}
            busy={batchRestoring || batchPurging}
            actions={[
              {
                icon: RotateCcw,
                label: "Restore",
                className: "bulk-bar-archive-btn",
                onClick: () => setShowBulkRestoreDialog(true),
                disabled: !canRestoreTrash,
              },
              {
                icon: Trash2,
                label: "Delete",
                className: "bulk-bar-destructive",
                onClick: () => setShowBulkPurgeDialog(true),
                disabled: !canPurgeTrash,
              },
            ]}
          />
        </div>

        {/* =================================================
            TABLES — both tabs are database-backed with the
            trash variants (Date Trashed column + Restore and
            Delete-forever actions).
        ================================================= */}

        {isEmployeeTab ? (
          employeeError ? (
            <LoadStateMessage
              variant="error"
              title="Couldn't load trashed employees"
              detail={employeeError}
            />
          ) : employeeLoading && employeeRecords.length === 0 ? (
            <PageLoader message="Loading trash records..." />
          ) : (
            <EmployeeTable
              columns={trashColumns}
              data={sortedRecords}
              loading={employeeLoading}
              hasMore={hasMore}
              onLoadMore={loadMoreEmployees}
              loadingMore={loadingMore}
              emptyMessage={
                search
                  ? "No trashed records match your search."
                  : "Trash Bin is empty."
              }
              variant="trash"
              showStateDate={false}
              onRestore={canRestoreTrash ? (record) => setRecordToRestore(record) : undefined}
              onDelete={canPurgeTrash ? (record) => setRecordToPurge(record) : undefined}
              deleteLabel="Delete Permanently"
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
              sortConfig={sortConfig}
              onSort={handleSort}
            />
          )
        ) : contractError ? (
          <LoadStateMessage
            variant="error"
            title="Couldn't load trashed contracts"
            detail={contractError}
          />
        ) : contractLoading && contractRecords.length === 0 ? (
          <PageLoader message="Loading trash records..." />
        ) : (
          <ContractServiceTable
            data={sortedRecords}
            loading={contractLoading}
            hasMore={hasMore}
            onLoadMore={loadMoreContracts}
            loadingMore={loadingMore}
            emptyMessage={
              search
                ? "No trashed records match your search."
                : "Trash Bin is empty."
            }
             variant="trash"
             selectedIds={selectedContractIds}
             onToggleSelect={handleToggleContractSelect}
             onToggleSelectAll={handleToggleContractSelectAll}
             onRestore={(record) => setRecordToRestore(record)}
             onDelete={(record) => setRecordToPurge(record)}
             sortConfig={sortConfig}
             onSort={handleSort}
             listState={{ activeTab, search, sortConfig }}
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
        requireIdentity
        confirmLabel="Restore"
        busyLabel="Restoring…"
        actionType="restore"
        busy={restoring}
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
        itemLabel="trashed record"
        itemLabelPlural="trashed records"
        title={
          bulkRestoreCount === 1
            ? "Restore this record?"
            : `Restore these ${bulkRestoreCount} records?`
        }
        bodyText={
          `The ${bulkRestoreCount} selected ${
            bulkRestoreCount === 1 ? "record" : "records"
          } will be returned to their appropriate active or archived lists.`
        }
        requireIdentity
        confirmLabel="Confirm Restore"
        badgeLabel="RESTORE"
        busyLabel="Restoring…"
        actionType="restore"
        busy={batchRestoring}
        onConfirm={handleBulkRestoreConfirm}
        onCancel={() => setShowBulkRestoreDialog(false)}
      />

      {/* BULK PERMANENT DELETE — selected records only, Security Passcode
          confirmation required. Unselected records are never touched. */}
      <SecurityPasscodeConfirmDialog
        open={showBulkPurgeDialog}
        count={bulkPurgeCount}
        itemLabel={isEmployeeTab ? "trashed employee" : "trashed contract"}
        itemLabelPlural={isEmployeeTab ? "trashed employees" : "trashed contracts"}
        title="Permanently Delete Selected Records"
        bodyText="This permanently deletes only the selected records and all their related data. This cannot be undone."
        names={bulkPurgeNames}
        namesLabel={isEmployeeTab ? "Selected employees" : "Selected contracts"}
        confirmLabel="Permanently Delete"
        busyLabel="Deleting…"
        busy={batchPurging}
        onConfirm={confirmBulkPurge}
        onCancel={() => setShowBulkPurgeDialog(false)}
      />

      

      {/* =====================================================
          PERMANENT DELETE — Security Passcode confirmation (irreversible)
      ===================================================== */}

      <SecurityPasscodeConfirmDialog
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
        names={recordToPurge?.full_name ? [recordToPurge.full_name] : []}
        namesLabel="Employee"
        confirmLabel="Permanently Delete"
        busyLabel="Deleting…"
        busy={purging}
        onConfirm={confirmPurge}
        onCancel={() => setRecordToPurge(null)}
      />

      {/* ── RESTORE VALIDATION — blocked restoration (plantilla conflict
          or any other restore failure). Styled dialog, never alert(). ── */}

      <RestoreConflictDialog
        open={Boolean(restoreError)}
        title={restoreError?.conflict ? "Unable to Restore Personnel" : "Restore Failed"}
        message={restoreError?.message || ""}
        details={restoreError?.details || []}
        note={restoreError?.note || null}
        onClose={() => setRestoreError(null)}
      />

      {/* =====================================================
          BULK CLEANUP — empty all / older than N days / custom
          date, with a live count preview and Security Passcode confirmation.
      ===================================================== */}

      {showCleanupDialog && (
        <TrashCleanupDialog
          busy={cleaningUp}
          onConfirm={confirmCleanup}
          onCancel={() => setShowCleanupDialog(false)}
        />
      )}

      {/* =====================================================
          EXPORT PREVIEW — the PDF is shown before download. It
          covers the trashed list(s) picked in the export menu:
          employees, contracts, or both.
      ===================================================== */}

      {exportPreview && (
        <ExportPreviewModal
          title={exportPreview.title}
          formats={["pdf"]}
          formatHints={{ pdf: "Print-ready table of the trashed records in view" }}
          previewKey={exportPreviewKey}
          buildPdf={buildExportPdf}
          onDownload={{ pdf: downloadExportPdf }}
          onClose={() => setExportPreview(null)}
        />
      )}
    </>
  );
}
