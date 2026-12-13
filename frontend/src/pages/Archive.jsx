import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import usePermission from "../hooks/usePermission";
import { useLocation } from "react-router-dom";
import { useRegisterRefresh } from "../context/RefreshContext";
import { Helmet } from "react-helmet-async";
import { Briefcase, Building2, RotateCcw, Trash2 } from "lucide-react";

import ArchiveConfirmDialog from "../components/archive/ArchiveConfirmDialog";
import ArchiveFilterPanel from "../components/archive/ArchiveFilterPanel";
import SearchBar from "../components/ui/SearchBar";
import BulkActionBar from "../components/ui/BulkActionBar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import RestoreConflictDialog from "../components/archive/RestoreConflictDialog";
import EmployeeTable from "../components/employees/EmployeeTable";
import ContractServiceTable from "../components/contracts/ContractofServiceTable";
import PreviousAssignmentCell from "../components/ui/PreviousAssignmentCell";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import SortDropdown from "../components/ui/SortDropdown";
import ExportMenu from "../components/ui/ExportMenu";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";

import { restoreErrorPayload, getArchivedEmployees, restoreEmployee, restoreArchivedBulk, trashEmployee, trashEmployeesBulk, friendlyTrashError } from "../api/recordStateApi";
import { showSuccess, showWarning } from "../utils/toast";
import { getArchivedContracts } from "../api/contractApi";
import { getDropdownOptions } from "../api/employeeApi";
import { CONTRACT_TYPE_OPTIONS } from "../utils/contractDecision";
import { nextSortConfig, sortDirectionConfig } from "../utils/tableSort";
import {
  ARCHIVED_CONTRACT_COLUMNS,
  ARCHIVED_EMPLOYEE_COLUMNS,
  buildRecordListRows,
  exportRecordListsPDF,
  recordListFileName,
} from "../utils/recordListExport";

import "../styles/pages/Archive.css";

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

// Both lists are paged. The search box and the column sort are sent to the
// server, which applies them to the whole archived set — never to the rows
// that happen to be loaded.
const LIST_PAGE_SIZE = 50;

// Advanced-filter facets offered on each archived list. Each key matches the
// query parameter the server reads (stateFilterClause in
// recordStateController); the values are the labels the user picks.
const ARCHIVED_DATE_OPTIONS = [
  { value: "this_week", label: "This week" },
  { value: "last_week", label: "Last week" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_year", label: "This year" },
  { value: "last_year", label: "Last year" },
];

const SEX_OPTIONS = [
  { value: "Male", label: "Male" },
  { value: "Female", label: "Female" },
];

const CIVIL_STATUS_OPTIONS = [
  { value: "Single", label: "Single" },
  { value: "Married", label: "Married" },
  { value: "Widowed", label: "Widowed" },
  { value: "Separated", label: "Separated" },
  { value: "Divorced", label: "Divorced" },
];

// What the PDF export can cover: one archived list, or both in one file.
const EXPORT_SCOPES = {
  employee: {
    title: "Export Archived Employees",
    documentTitle: "Archived Employees",
    stem: "archived-employees",
  },
  contract: {
    title: "Export Archived Contract of Service / Job Order",
    documentTitle: "Archived Contract of Service / Job Order",
    stem: "archived-contracts",
  },
  both: {
    title: "Export All Archived Records",
    documentTitle: "Archived Records",
    stem: "archived-records",
  },
};

export default function ArchivePage() {
  const location = useLocation();
  // Returning from a contract profile restores this tab and list state.
  const restored = location.state?.listState || {};

  const [activeTab, setActiveTab] = useState(restored.activeTab ?? "employee");

  const [search, setSearch] = useState(restored.search ?? "");
  const [sortConfig, setSortConfig] = useState(
    restored.sortConfig ?? { key: null, direction: "asc" },
  );

  // Bump to re-fetch both lists from the server (after restore).
  const [refreshKey, setRefreshKey] = useState(0);

  // ── DB-backed archived employees (official records) ──
  const [dbEmployees, setDbEmployees] = useState([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [dbError, setDbError] = useState(null);
  const [employeeTotal, setEmployeeTotal] = useState(0);
  const [employeeLoadingMore, setEmployeeLoadingMore] = useState(false);

  // ── DB-backed archived contracts ──
  const [dbContracts, setDbContracts] = useState([]);
  const [contractLoading, setContractLoading] = useState(true);
  const [contractError, setContractError] = useState(null);
  const [contractTotal, setContractTotal] = useState(0);
  const [contractLoadingMore, setContractLoadingMore] = useState(false);

  // Advanced filters, kept per tab: { facetKey: [picked value, ...] }.
  const [employeeFilters, setEmployeeFilters] = useState({});
  const [contractFilters, setContractFilters] = useState({});

  // Options for the filter panel, loaded once from the shared dropdowns.
  const [filterOptions, setFilterOptions] = useState({
    operatingUnits: [],
    placesOfAssignment: [],
  });
  // Until the request answers, an empty group must say "Loading", not "No
  // options yet" — the panel can be opened before the list arrives.
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    getDropdownOptions()
      .then((data) => {
        if (cancelled || !data) return;
        setFilterOptions({
          operatingUnits: data.operatingUnits || [],
          placesOfAssignment: data.placesOfAssignment || [],
        });
      })
      .catch(() => {
        // The panel still opens; it only offers the fixed options.
      })
      .finally(() => {
        if (!cancelled) setFilterOptionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // The toolbar term is debounced before it reaches the server.
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Single restore target
  const [recordToRestore, setRecordToRestore] = useState(null);

  // Batch restore selection state (employee tab only)
  const [selectedIds, setSelectedIds] = useState(new Set());
  const canRestoreArchive = usePermission("employees", "restore");
  const canTrashArchive = usePermission("employees", "delete");
  const [selectedContractIds, setSelectedContractIds] = useState(new Set());
  const [batchRestoring, setBatchRestoring] = useState(false);
  // Bulk restore asks for confirmation before touching any record.
  const [showBulkRestoreDialog, setShowBulkRestoreDialog] = useState(false);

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

  // Responses can arrive out of order (a search change while "Load more" is in
  // flight), so only the newest request may write to its list.
  const employeeRequestSeq = useRef(0);
  const contractRequestSeq = useRef(0);

  // Set after the first answer of each list. Later refetches use it to decide
  // the quiet mode: an empty list keeps its table too, so sorting or filtering
  // it does not show the page loader again.
  const archivedEmployeeLoadedRef = useRef(false);
  const archivedContractLoadedRef = useRef(false);

  // Load one page of archived employees; `append` fetches the next one.
  // `quiet` refetches without flipping the loading flag, so a sort or search
  // change keeps the rows on screen and the table does not flash "Loading".
  const fetchArchivedEmployees = useCallback(
    async ({ offset, append, quiet = false }) => {
      // Defer so setState isn't synchronous with the effect call stack.
      await Promise.resolve();

      const seq = ++employeeRequestSeq.current;
      if (append) setEmployeeLoadingMore(true);
      else if (!quiet) setDbLoading(true);

      try {
        const data = await getArchivedEmployees({
          offset,
          limit: LIST_PAGE_SIZE,
          q: debouncedSearch,
          sort: sortConfig.key,
          dir: sortConfig.direction,
          filters: employeeFilters,
        });
        if (seq !== employeeRequestSeq.current) return;
        // The first answer is in: later refetches must not flash the loader,
        // even when the list is empty.
        archivedEmployeeLoadedRef.current = true;
        setDbEmployees((current) => (append ? [...current, ...data] : data));
        setEmployeeTotal(Number(data.total) || 0);
        setDbError(null);
      } catch (err) {
        // A stale failure must not replace the list a newer request filled.
        if (seq !== employeeRequestSeq.current) return;
        // A failed "Load more" must not wipe the rows already shown.
        if (append) showWarning(err.message, { key: "archive-more" });
        else setDbError(err.message);
      } finally {
        if (seq === employeeRequestSeq.current) {
          if (append) setEmployeeLoadingMore(false);
          else if (!quiet) setDbLoading(false);
        }
      }
    },
    [debouncedSearch, sortConfig.key, sortConfig.direction, employeeFilters],
  );

  useEffect(() => {
    fetchArchivedEmployees({
      offset: 0,
      append: false,
      quiet: archivedEmployeeLoadedRef.current,
    });
  }, [fetchArchivedEmployees, refreshKey]);

  const loadMoreEmployees = () => {
    if (employeeLoadingMore) return;
    fetchArchivedEmployees({ offset: dbEmployees.length, append: true });
  };

  // Load one page of archived contracts; `append` fetches the next one.
  // `quiet` behaves like the employee loader above.
  const fetchArchivedContracts = useCallback(
    async ({ offset, append, quiet = false }) => {
      // Defer so setState isn't synchronous with the effect call stack.
      await Promise.resolve();

      const seq = ++contractRequestSeq.current;
      if (append) setContractLoadingMore(true);
      else if (!quiet) setContractLoading(true);

      try {
        const data = await getArchivedContracts({
          offset,
          limit: LIST_PAGE_SIZE,
          q: debouncedSearch,
          sort: sortConfig.key,
          dir: sortConfig.direction,
          filters: contractFilters,
        });
        if (seq !== contractRequestSeq.current) return;
        archivedContractLoadedRef.current = true;
        setDbContracts((current) => (append ? [...current, ...data] : data));
        setContractTotal(Number(data.total) || 0);
        setContractError(null);
      } catch (err) {
        if (seq !== contractRequestSeq.current) return;
        if (append) showWarning(err.message, { key: "archive-more" });
        else setContractError(err.message);
      } finally {
        if (seq === contractRequestSeq.current) {
          if (append) setContractLoadingMore(false);
          else if (!quiet) setContractLoading(false);
        }
      }
    },
    [debouncedSearch, sortConfig.key, sortConfig.direction, contractFilters],
  );

  useEffect(() => {
    fetchArchivedContracts({
      offset: 0,
      append: false,
      quiet: archivedContractLoadedRef.current,
    });
  }, [fetchArchivedContracts, refreshKey]);

  useRegisterRefresh("archive", useCallback(() => setRefreshKey((n) => n + 1), []));

  const loadMoreContracts = () => {
    if (contractLoadingMore) return;
    fetchArchivedContracts({ offset: dbContracts.length, append: true });
  };

  // Each tab feeds its own table shape, and its own page of rows, from its
  // own endpoint.
  const records = isEmployeeTab ? dbEmployees : dbContracts;
  const loading = isEmployeeTab ? dbLoading : contractLoading;
  const total = isEmployeeTab ? employeeTotal : contractTotal;
  const loadingMore = isEmployeeTab ? employeeLoadingMore : contractLoadingMore;

  // Counters are the server's totals, not the number of loaded rows.
  const counts = {
    employee: employeeTotal,
    contract: contractTotal,
  };

  // The server already applied the search and the ordering, so the tables
  // render the response as-is. `visibleRecords` keeps the selection helpers
  // reading the same list the table shows.
  const visibleRecords = records;
  const sortedRecords = records;
  const hasMore = records.length < total;

  // ── BATCH RESTORE — Archive → Active (multiple records, employee tab only) ──
  // Records whose plantilla item is already occupied are skipped by the backend.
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
      const result = await restoreArchivedBulk(ids);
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
      const trashed = result?.trashed ?? moved.size;
      const skipped = bulkTrashIds.length - trashed;
      if (skipped > 0) {
        showWarning(
          `${trashed} ${trashed === 1 ? "record moved" : "records moved"} to the Trash Bin; ${skipped} could not be moved.`,
          { key: "trash" },
        );
      } else {
        showSuccess(`${trashed} ${trashed === 1 ? "record" : "records"} moved to the Trash Bin.`, {
          key: "trash",
        });
      }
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
      showSuccess("Record moved to the Trash Bin.", {
        key: "trash",
      });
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
      showSuccess("Record restored to the active list.", { key: "restore" });
    } catch (err) {
      setRecordToRestore(null);
      setRestoreError(restoreErrorPayload(err, RESTORE_CONFLICT_NOTE));
    }
  };

  // ==============================================
  // EMPLOYEE TABLE COLUMNS
  //
  // Same columns as the Employees page (which feeds
  // EmployeeTable), minus the select column — the
  // archive table is read-only except for Restore.
  // Same order as the active list: name first.
  // ==============================================

  const employeeColumns = [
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
          date={row.archived_at}
          dateLabel="Date archived"
          status={row.plantilla_status}
          label={row.plantilla_status_label}
          reason={row.plantilla_status_reason}
        />
      ),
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

  // =======================================================
  // ADVANCED FILTERS
  //
  // Each tab lists only the facets its table can show. The picked values go
  // to the server with the page request, so the search, the count and the
  // export always describe the same filtered set.
  // =======================================================

  const employeeFilterGroups = [
    {
      key: "operatingUnit",
      title: "Operating Unit",
      options: filterOptions.operatingUnits.map((option) => ({
        value: option.operating_unit_name,
        label: option.operating_unit_name,
      })),
    },
    {
      key: "placeOfAssignment",
      title: "Place of Assignment",
      options: filterOptions.placesOfAssignment.map((option) => ({
        value: option.place_name,
        label: option.place_name,
      })),
    },
    { key: "sex", title: "Sex", options: SEX_OPTIONS },
    { key: "civilStatus", title: "Civil Status", options: CIVIL_STATUS_OPTIONS },
    { key: "archivedDate", title: "Date Archived", options: ARCHIVED_DATE_OPTIONS },
  ];

  const contractFilterGroups = [
    {
      key: "contractType",
      title: "Contract Type",
      options: CONTRACT_TYPE_OPTIONS.map((type) => ({ value: type, label: type })),
    },
    { key: "sex", title: "Sex", options: SEX_OPTIONS },
    { key: "civilStatus", title: "Civil Status", options: CIVIL_STATUS_OPTIONS },
    { key: "archivedDate", title: "Date Archived", options: ARCHIVED_DATE_OPTIONS },
  ];

  const activeFilterGroups = isEmployeeTab ? employeeFilterGroups : contractFilterGroups;
  const activeFiltersState = isEmployeeTab ? employeeFilters : contractFilters;

  const hasActiveFilters = activeFilterGroups.some(
    (group) => (activeFiltersState[group.key] || []).length > 0,
  );

  // =======================================================
  // PDF EXPORT
  //
  // The export button offers the two archived lists separately or both in
  // one file. Either way the document follows the page's search and sort,
  // so it prints the rows the tables currently hold.
  // =======================================================

  const employeeExportRecords = dbEmployees;
  const contractExportRecords = dbContracts;

  const [exportPreview, setExportPreview] = useState(null);

  // The tables the picked export covers, in document order.
  const exportReports = useMemo(() => {
    if (!exportPreview) return [];

    const reports = [];

    if (exportPreview.scope !== "contract") {
      reports.push({
        title: "Archived Employees",
        columns: ARCHIVED_EMPLOYEE_COLUMNS,
        records: employeeExportRecords,
      });
    }

    if (exportPreview.scope !== "employee") {
      reports.push({
        title: "Archived Contract of Service / Job Order",
        columns: ARCHIVED_CONTRACT_COLUMNS,
        records: contractExportRecords,
        // Both lists in one file: the contracts start on their own page.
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
    : "archived-records.pdf";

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

  // The export menu: what the file covers — the archived employees, the
  // archived contracts, or both.
  const employeeExportCount = employeeExportRecords.length;
  const contractExportCount = contractExportRecords.length;

  const exportCategories = [
    {
      id: "employee",
      label: "Archived Employees",
      description:
        employeeExportCount > 0
          ? `${employeeExportCount} archived ${
              employeeExportCount === 1 ? "employee" : "employees"
            } in view`
          : "No archived employees to export",
      disabled: employeeExportCount === 0,
      onClick: () => setExportPreview({ scope: "employee", ...EXPORT_SCOPES.employee }),
    },
    {
      id: "contract",
      label: "Archived Contract of Service / Job Order",
      description:
        contractExportCount > 0
          ? `${contractExportCount} archived ${
              contractExportCount === 1 ? "contract" : "contracts"
            } in view`
          : "No archived contracts to export",
      disabled: contractExportCount === 0,
      onClick: () => setExportPreview({ scope: "contract", ...EXPORT_SCOPES.contract }),
    },
    {
      id: "both",
      label: "All Archived Records",
      description:
        employeeExportCount + contractExportCount > 0
          ? "Employees and contracts, each list on its own page"
          : "Nothing archived to export",
      disabled: employeeExportCount + contractExportCount === 0,
      onClick: () => setExportPreview({ scope: "both", ...EXPORT_SCOPES.both }),
    },
  ];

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

            <span className="archive-total-number">
              {counts.employee + counts.contract}
            </span>
          </h1>

          <div className="header-actions">
            {!loading && (
              <ExportMenu label="Export PDF" categories={exportCategories} />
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
                  setEmployeeFilters({});
                  setContractFilters({});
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

        <div className="archive-toolbar search-filter-row">
          <SearchBar
            placeholder={
              isEmployeeTab
                ? "Search by name or item number"
                : "Search by name"
            }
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

          <ArchiveFilterPanel
            groups={activeFilterGroups}
            value={activeFiltersState}
            optionsLoading={filterOptionsLoading}
            onChange={isEmployeeTab ? setEmployeeFilters : setContractFilters}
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
                disabled: !canRestoreArchive,
              },
              {
                icon: Trash2,
                label: "Move to Trash",
                className: "bulk-bar-destructive",
                onClick: () => setShowBulkTrashDialog(true),
                disabled: !canTrashArchive,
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
                disabled: !canRestoreArchive,
              },
              {
                icon: Trash2,
                label: "Move to Trash",
                className: "bulk-bar-destructive",
                onClick: () => setShowBulkTrashDialog(true),
                disabled: !canTrashArchive,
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
          ) : dbLoading && dbEmployees.length === 0 ? (
            <PageLoader message="Loading archived records..." />
          ) : (
            <EmployeeTable
              columns={employeeColumns}
              data={sortedRecords}
              loading={dbLoading}
              hasMore={hasMore}
              onLoadMore={loadMoreEmployees}
              loadingMore={loadingMore}
              emptyMessage={
                search || hasActiveFilters
                  ? "No archived records match your search or filters."
                  : "No archived records yet."
              }
              variant="archive"
              showStateDate={false}
              onRestore={canRestoreArchive ? (record) => setRecordToRestore(record) : undefined}
              onDelete={canTrashArchive ? (record) => setRecordToTrash(record) : undefined}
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
        ) : contractLoading && dbContracts.length === 0 ? (
          <PageLoader message="Loading archived records..." />
        ) : (
          <ContractServiceTable
            data={sortedRecords}
            loading={loading}
            hasMore={hasMore}
            onLoadMore={loadMoreContracts}
            loadingMore={loadingMore}
            emptyMessage={
              search || hasActiveFilters
                ? "No archived records match your search or filters."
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
            listState={{ activeTab, search, sortConfig }}
          />
        )}
      </div>

      {/* =====================================================
          EXPORT PREVIEW — the PDF is shown before it is downloaded.
          It covers the archived list(s) the user picked in the export
          menu: employees, contracts, or both.
      ===================================================== */}

      {exportPreview && (
        <ExportPreviewModal
          title={exportPreview.title}
          formats={["pdf"]}
          formatHints={{ pdf: "Print-ready table of the archived records in view" }}
          previewKey={exportPreviewKey}
          buildPdf={buildExportPdf}
          onDownload={{ pdf: downloadExportPdf }}
          onClose={() => setExportPreview(null)}
        />
      )}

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
        requireIdentity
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
        subject={recordToTrash?.full_name}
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
