import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";

import AddForm from "../components/plantilla/Addform";
import EmployeeTable from "../components/employees/EmployeeTable";
import EmployeeToolbar from "../components/employees/EmployeeToolbar";
import PageLoader from "../components/ui/PageLoader";
import SortDropdown from "../components/ui/SortDropdown";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import { useRegisterRefresh } from "../context/RefreshContext";
import ArchiveConfirmDialog from "../components/archive/ArchiveConfirmDialog";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import BulkActionBar from "../components/ui/BulkActionBar";
import TagDots from "../components/tags/TagDots";
import TagPicker from "../components/tags/TagPicker";
import { useTags } from "../context/tags";
import EmptyStateLabel from "../components/ui/EmptyStateLabel";
import {
  getEmploymentStatusDisplay,
  isEmptyStateText,
  NO_SERVICE_RECORD,
} from "../utils/serviceRecord";
import {
  cleanDisplayLabel,
  formatEmployeeName,
  formatEmployeeNameByLastName,
} from "../utils/display";
import { showError, showSuccess, showWarning } from "../utils/toast";
import { buildExportCategories } from "../utils/exportCategories";
import { previewSignature } from "../utils/employeeSelection";
import { nextSortConfig, sortDirectionConfig } from "../utils/tableSort";

import { Archive, Tag, Trash2 } from "lucide-react";

import {
  getAllEmployees,
  getAllOfficialEmployeesForExport,
  getDropdownOptions,
  getServiceRecordHistory,
  getSuspensions,
  getVacantPlantillaItems,
} from "../api/employeeApi";

import { trashEmployee, archiveEmployee } from "../api/recordStateApi";
import { getEmployeeLeaveLedger } from "../api/leaveApi";

import ExportMenu from "../components/ui/ExportMenu";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";

import {
  exportEmployeeListPDF,
  exportEmployeeProfileAllDataPDF,
  exportEmployeeServiceRecordsPDF,
  exportEmployeeDataOnlyXLSX,
} from "../utils/employeeExport";

import {
  buildEmployeeDataOnlyXLSX,
  DATA_ONLY_TEMPLATE_NAME,
} from "../utils/exportEmployeeDataOnlyXLSX";
import {
  buildServiceRecordXLSXPreview,
  exportEmployeeServiceRecordsXLSX,
} from "../utils/exportServiceRecordXLSX";
import {
  createServiceRecordDetails,
  SERVICE_RECORD_DETAIL_FIELDS,
} from "../utils/serviceRecordForm";
import { loadExportDefaults } from "../utils/exportDefaultsLoader";
import {
  exportEmployeeLeaveRecordsPDF,
  exportEmployeeLeaveRecordsXLSX,
  buildLeaveRecordXLSXPreview,
  createLeaveRecordDetails,
  leaveRecordYears,
  leaveRecordYear,
  leaveRecordsForYear,
  LEAVE_RECORD_DETAIL_FIELDS,
} from "../utils/leaveRecordExport";
import {
  exportFullEmployeeDataXLSX,
  fullEmployeeDataXlsxPreview,
  workbookSheetsPreview,
} from "../utils/exportProfileXLSX";
import {
  PREVIEW_FORM_LIMIT,
  buildServiceRecordSetPreview,
  buildServiceRecordSetXLSXPreview,
  exportServiceRecordSetPDF,
  exportServiceRecordSetXLSX,
  buildLeaveRecordSetPreview,
  buildLeaveRecordSetXLSXPreview,
  exportLeaveRecordSetPDF,
  exportLeaveRecordSetXLSX,
  leaveRecordSetForYear,
} from "../utils/recordSetExport";
import { fetchTemplateBuffer } from "../utils/templateXLSX";
import { xlsxWorkbookPreview } from "../utils/xlsxPreview";

import { Helmet } from "react-helmet-async";

import "../styles/components/EmployeeCheckbox.css";
import "../styles/pages/Employees.css";
import "../styles/pages/Dashboard.css";

// "Date Added" time buckets are evaluated in SQL (DATE_ADDED_BUCKET_SQL on the
// backend) because the list is paginated — a bucket computed here would only
// see the loaded page.

function hasCurrentSuspension(employee) {
  const employmentStatus = String(employee.employment_status_name || "").toLowerCase();

  if (employmentStatus.includes("suspend")) {
    return true;
  }

  const suspension = Array.isArray(employee.suspension)
    ? employee.suspension[0]
    : employee.suspension;

  if (!suspension) {
    return false;
  }

  const start = suspension.start_date || suspension.startDate || suspension.from_date;
  const end = suspension.end_date || suspension.endDate || suspension.to_date;
  const today = new Date();

  if (!start || new Date(start) > today) {
    return false;
  }

  return !end || new Date(end) >= today;
}

export default function EmployeesPage() {
  // ==========================================
  // STATE
  // ==========================================

  const [, setSearchParams] = useSearchParams();

  // Read initial filter state from the URL so it survives navigation to a
  // record's profile and back (browser Back restores the query string).
  // Fall back to sessionStorage for cases where the query string is dropped
  // during client-side navigation.
  let initialSearch = "";
  try {
    if (typeof window !== "undefined" && !window.location.search) {
      const stored = sessionStorage.getItem("employees:listUrl");
      if (stored && stored.includes("?")) {
        initialSearch = stored.split("?")[1];
      }
    } else if (typeof window !== "undefined") {
      initialSearch = window.location.search.replace(/^\?/, "");
    }
  } catch {
    /* ignore */
  }
  const initialParams = new URLSearchParams(initialSearch);

  const readList = (key) => {
    const v = initialParams.get(key);
    return v ? v.split(",").filter(Boolean) : [];
  };

  const [isOpen, setIsOpen] = useState(false);

  const [search, setSearch] = useState(initialParams.get("q") || "");

  // Search runs in the database, not over the rows this browser happens to
  // hold, so it is debounced: one request per pause, passed to getAllEmployees
  // as `q`. The Filters-panel facets travel the same way (see activeFilters).
  const [debouncedSearch, setDebouncedSearch] = useState(
    () => (initialParams.get("q") || "").trim(),
  );

  const [operatingUnit, setOperatingUnit] = useState(() => readList("operatingUnit"));
  const [status, setStatus] = useState(() => readList("status"));
  const [placeOfAssignment, setPlaceOfAssignment] = useState(() => readList("placeOfAssignment"));
  const [sex, setSex] = useState(() => readList("sex"));
  const [civilStatus, setCivilStatus] = useState(() => readList("civilStatus"));
  const [suspension, setSuspension] = useState(() => readList("suspension"));

  const [serviceRecord, setServiceRecord] = useState(() => readList("serviceRecord"));

  const [dateAdded, setDateAdded] = useState(() => readList("dateAdded"));
  // Tag filter: record ids must carry ALL selected tags (server-side filter).
  const [tagFilter, setTagFilter] = useState(() => readList("tags"));

  const [sortConfig, setSortConfig] = useState(() => {
    const s = initialParams.get("sort");
    if (!s) return { key: null, direction: "asc" };
    const [key, direction] = s.split(":");
    return { key: key || null, direction: direction === "desc" ? "desc" : "asc" };
  });

  // The Filters panel runs in the database too (see employeeFilterClause on
  // the backend). `newest`/`oldest` are ordering values, not buckets — they are
  // sent as the sort (see listSort) instead of as a dateAdded filter.
  const activeFilters = useMemo(
    () => ({
      operatingUnit,
      status,
      placeOfAssignment,
      sex,
      civilStatus,
      suspension,
      serviceRecord,
      // The API and the server filter read the tag ids from the `tags` key.
      tags: tagFilter,
      dateAdded: dateAdded.filter((value) => value !== "newest" && value !== "oldest"),
    }),
    [operatingUnit, status, placeOfAssignment, sex, civilStatus, suspension, serviceRecord, tagFilter, dateAdded],
  );

  const [employees, setEmployees] = useState([]);
  const [dbTotalCount, setDbTotalCount] = useState(0);
  // Sex / employment-status counts for the stat chips, aggregated by the
  // database over the whole population (null until the first load).
  const [dbStats, setDbStats] = useState(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  // Sync filter state -> URL so it survives navigation to a profile and back.
  // Uses replace to avoid polluting browser history on every keystroke.
  // Also stash the full list URL in sessionStorage as a fallback for cases
  // where the query string is dropped during client-side navigation.
  // Column sort / "Date Added" ordering, also evaluated by the database: the
  // list is paginated, so sorting in the browser only reordered one page.
  // "Date Added" wins over the column sort when it is set, as before.
  const listSort = useMemo(() => {
    if (dateAdded.includes("newest")) return { sort: "newest", dir: "desc" };
    if (dateAdded.includes("oldest")) return { sort: "oldest", dir: "asc" };
    if (!sortConfig.key) return null;
    return { sort: sortConfig.key, dir: sortConfig.direction };
  }, [dateAdded, sortConfig]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (operatingUnit.length) params.set("operatingUnit", operatingUnit.join(","));
    if (status.length) params.set("status", status.join(","));
    if (placeOfAssignment.length) params.set("placeOfAssignment", placeOfAssignment.join(","));
    if (sex.length) params.set("sex", sex.join(","));
    if (civilStatus.length) params.set("civilStatus", civilStatus.join(","));
    if (suspension.length) params.set("suspension", suspension.join(","));
    if (serviceRecord.length) params.set("serviceRecord", serviceRecord.join(","));
    if (tagFilter.length) params.set("tags", tagFilter.join(","));
    if (dateAdded.length) params.set("dateAdded", dateAdded.join(","));
    if (sortConfig.key) params.set("sort", `${sortConfig.key}:${sortConfig.direction}`);
    const searchStr = params.toString();
    const url = searchStr ? `/employees?${searchStr}` : "/employees";
    setSearchParams(params, { replace: true });
    try {
      sessionStorage.setItem("employees:listUrl", url);
    } catch {
      /* ignore */
    }
  }, [search, operatingUnit, status, placeOfAssignment, sex, civilStatus, suspension, serviceRecord, tagFilter, dateAdded, sortConfig, setSearchParams]);

  // Sort state as plain strings: the re-query effect below depends on the
  // collapsed key (not a fresh object identity every render), and the loader
  // and "Load more" read the two values directly.
  const sortBy = listSort?.sort || "";
  const sortDir = listSort?.dir || "";
  const listSortKey = sortBy ? `${sortBy}:${sortDir}` : "";

  // Employee IDs currently being archived — lets the table/row disable or
  // gray itself out mid-request instead of the click feeling like a no-op.
  const [deletingIds, setDeletingIds] = useState(() => new Set());

  // Employee pending delete — shown in the type-to-confirm dialog
  const [employeeToDelete, setEmployeeToDelete] = useState(null);

  // Pending single-row delete dialog — separate flag so the shared
  // ArchiveConfirmDialog can serve both the per-row (hover trash icon) flow.
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // ── ARCHIVE (preserves the record as historical data) ──
  // Separate flow from Delete (→ Trash Bin): archived employees keep all
  // data + service history and are restorable from the Archive page.
  const [employeeToArchive, setEmployeeToArchive] = useState(null);
  const [showArchiveRowConfirm, setShowArchiveRowConfirm] = useState(false);
  const [archivingRow, setArchivingRow] = useState(false);

  // ==========================================
  // MULTIPLE SELECTION STATE
  //
  // selectedIds holds every checked employee.
  // The BulkActionBar appears once at least one
  // row is selected.
  // ==========================================

  const [selectedIds, setSelectedIds] = useState(() => new Set());

  const [archivingSelected, setArchivingSelected] = useState(false);

  // Bulk (multi-select) Delete / Archive confirmation dialogs. Bulk actions use
  // the shared type-to-confirm dialog; single-row actions use the simple one.
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkArchiveOpen, setBulkArchiveOpen] = useState(false);

  const [operatingUnitOptions, setOperatingUnitOptions] = useState([]);

  const [statusOptions, setStatusOptions] = useState([]);

  const [placeOfAssignmentOptions, setPlaceOfAssignmentOptions] = useState([]);

  // Personnel tags: shared tag list + the open row/bulk picker.
  const {
    tags: allTags,
    listVersion,
    canView: canViewTags,
    canAssign: canAssignTags,
  } = useTags();
  const [tagPicker, setTagPicker] = useState(null);

  // ==========================================
  // LOAD EMPLOYEES
  //
  // Reusable async loader — used both by the
  // initial-load effect (with a cancellation guard,
  // via isCancelled) and by handleEmployeeAdded,
  // which calls it directly from an event handler
  // where a cancellation guard isn't needed.
  // ==========================================

  const fetchEmployees = async (
    isCancelled = () => false,
    { silent = false, keepCount = false } = {},
  ) => {
    await Promise.resolve(); // defer so setState below isn't sync w/ the effect call stack

    if (!silent) setLoading(true);

    if (!silent) setError(null);

    try {
      const query = {
        q: debouncedSearch,
        filters: activeFilters,
        sort: sortBy,
        dir: sortDir,
      };

      // A realtime refresh re-reads what is on screen instead of the first
      // page: the user may have paged through several "Load more" requests,
      // and a websocket event must not collapse the table (or the export
      // selection) back to the default page.
      const loadedCount = employees.length;
      let data;

      if (!keepCount || loadedCount <= 100) {
        data = await getAllEmployees(query);
      } else {
        data = [];
        let total;
        let stats;

        while (data.length < loadedCount) {
          const page = await getAllEmployees({
            ...query,
            offset: data.length,
            limit: Math.min(200, loadedCount - data.length),
          });
          total = page.total ?? total;
          stats = page.stats ?? stats;
          if (!page.length) break;
          data.push(...page);
          if (total !== undefined && data.length >= total) break;
        }

        data.total = total;
        data.stats = stats;
      }

      // The backend already excludes archived and trashed employees from
      // the active list, so no client-side snapshot merging is needed —
      // restoring a record simply flips its state on the server and it
      // reappears here on the next fetch.

      // Suspension records are DB-backed now — the API attaches each
      // employee's latest suspension (as an array) directly to the row.
      const employeesWithSuspensions = data.map((employee) => ({
        ...employee,
        is_currently_suspended: hasCurrentSuspension(employee),
      }));

      if (!isCancelled()) {
        employeesWithSuspensions.total = data.total;
        employeesWithSuspensions.stats = data.stats;
        setEmployees(employeesWithSuspensions);
        if (data.total !== undefined) {
          setDbTotalCount(data.total);
        }
        // Population-wide counts for the stat chips come from the server, so
        // they stay correct once the list is paginated.
        if (data.stats) {
          setDbStats(data.stats);
        }
      }
    } catch (err) {
      if (!isCancelled() && !silent) {
        setError(err.message);
      }
    } finally {
      if (!isCancelled() && !silent) {
        setLoading(false);
      }
    }
  };

  // Latest loader on a ref: the search and refresh effects below must always
  // call the current closure (and current debounced term) without re-running
  // their effects on every render.
  const fetchEmployeesRef = useRef(fetchEmployees);

  // A tag rename or delete changes what the rows show; re-read them quietly.
  const tagVersionRef = useRef(listVersion);
  useEffect(() => {
    if (tagVersionRef.current === listVersion) return;
    tagVersionRef.current = listVersion;
    fetchEmployeesRef.current(() => false, { silent: true });
  }, [listVersion]);
  useEffect(() => {
    fetchEmployeesRef.current = fetchEmployees;
  });

  // ==========================================
  // SEARCH (server-side, debounced)
  // ==========================================

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return undefined;
    const timer = window.setTimeout(() => setDebouncedSearch(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  // Re-query the server when the search term or any filter changes, so the
  // result set (and its total) reflects the whole population. The first run is
  // skipped: the initial-load effect below already fetches with these values.
  const queryEffectMounted = useRef(false);
  const filterKey = useMemo(
    () =>
      [
        activeFilters.operatingUnit,
        activeFilters.status,
        activeFilters.placeOfAssignment,
        activeFilters.sex,
        activeFilters.civilStatus,
        activeFilters.suspension,
        activeFilters.serviceRecord,
        activeFilters.tags,
        activeFilters.dateAdded,
      ]
        .map((values) => values.join("\u0001"))
        .join("\u0002"),
    [activeFilters],
  );
  useEffect(() => {
    if (!queryEffectMounted.current) {
      queryEffectMounted.current = true;
      return undefined;
    }
    let cancelled = false;
    fetchEmployeesRef.current(() => cancelled, { silent: true });
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, filterKey, listSortKey]);

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {
    let cancelled = false;
    fetchEmployeesRef.current(() => cancelled);

    async function loadFilterOptions() {
      try {
        const data = await getDropdownOptions();

        if (cancelled) return;

        setOperatingUnitOptions(data.operatingUnits);

        setStatusOptions(data.employmentStatuses);

        setPlaceOfAssignmentOptions(data.placesOfAssignment);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load filter options:", err);
        }
      }
    }

    loadFilterOptions();

    return () => {
      cancelled = true;
    };
  }, []);

  // Registered loaders are re-run by the single configurable refresh bus;
  // silent mode keeps the table's filters, pagination and loading flags.
  useRegisterRefresh(
    "employees",
    useCallback(async () => {
      await fetchEmployeesRef.current(() => false, {
        silent: true,
        keepCount: true,
      });
    }, []),
  );



  // ==========================================
  // DELETE EMPLOYEE
  //
  // The table calls onDelete(employeeObj) which
  // opens the type-to-confirm delete dialog. Only
  // the confirm handler hits the API.
  // ==========================================

  const handleDeleteEmployee = async (employeeId) => {
    setDeletingIds((prev) => new Set(prev).add(employeeId));

    try {
      // Moving to the Trash Bin is a server-side state change now — the
      // record (with all its service history) stays in the database and can
      // be restored from the Trash Bin page or permanently deleted there.
      await trashEmployee(employeeId);
      showSuccess("Employee moved to the Trash Bin.", {
        key: "employee-delete",
      });

      setEmployees((currentEmployees) =>
        currentEmployees.filter(
          (employee) => employee.employee_id !== employeeId,
        ),
      );

      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(employeeId);
        return next;
      });
    } catch {
      showError("Could not move the employee to the Trash Bin. Please try again.", { key: "employee-delete" });
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(employeeId);
        return next;
      });
    }
  };

  // ==========================================
  // ARCHIVE EMPLOYEE (single row)
  //
  // Archived = historical/reference state: everything stays in the
  // database (unlike Delete which moves to the Trash Bin) and the
  // record can be restored from the Archive page later.
  // ==========================================

  const handleArchiveEmployee = async (employeeId) => {
    setDeletingIds((prev) => new Set(prev).add(employeeId));
    setArchivingRow(true);

    try {
      await archiveEmployee(employeeId);

      setEmployees((currentEmployees) =>
        currentEmployees.filter(
          (employee) => employee.employee_id !== employeeId,
        ),
      );

      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(employeeId);
        return next;
      });

      showSuccess("Employee moved to the Archive.", { key: "employee-archive" });
    } catch {
      showError("Could not move the employee to the Archive. Please try again.", { key: "employee-archive" });
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(employeeId);
        return next;
      });
      setArchivingRow(false);
      setShowArchiveRowConfirm(false);
      setEmployeeToArchive(null);
    }
  };

  // ==========================================
  // BULK ARCHIVE SELECTED
  //
  // Same per-row loop as the bulk delete: one
  // failure doesn't discard the rest — successful
  // IDs leave the list, failed ones stay selected
  // so the user can retry.
  // ==========================================

  const confirmBulkArchive = async () => {
    const targetIds = Array.from(selectedIds);

    setArchivingSelected(true);
    setDeletingIds((prev) => new Set([...prev, ...targetIds]));

    const archivedIds = [];
    const failedIds = [];

    for (const employeeId of targetIds) {
      try {
        // Archiving is a server-side state change — data + service history
        // are fully preserved and the record shows on the Archive page.
        await archiveEmployee(employeeId);
        archivedIds.push(employeeId);
      } catch (err) {
        console.error(`Failed to archive employee ${employeeId}:`, err);
        failedIds.push(employeeId);
      }
    }

    setEmployees((currentEmployees) =>
      currentEmployees.filter(
        (employee) => !archivedIds.includes(employee.employee_id),
      ),
    );

    setDeletingIds((prev) => {
      const next = new Set(prev);
      targetIds.forEach((employeeId) => next.delete(employeeId));
      return next;
    });

    setSelectedIds(new Set(failedIds));

    setArchivingSelected(false);

    if (failedIds.length > 0 && archivedIds.length > 0) {
      showWarning(
        `${archivedIds.length} ${archivedIds.length === 1 ? "employee archived" : "employees archived"}; ${failedIds.length} could not be archived.`,
        { key: "employee-archive" },
      );
    } else if (failedIds.length > 0) {
      showError("Could not archive the selected employees. Please try again.", { key: "employee-archive" });
    } else {
      showSuccess(
        `${archivedIds.length} ${archivedIds.length === 1 ? "employee" : "employees"} moved to the Archive.`,
        { key: "employee-archive" },
      );
    }
  };

  // ==========================================
  // BULK DELETE — moves selected records to Trash Bin
  // ==========================================

  const confirmBulkDelete = async () => {
    const targetIds = Array.from(selectedIds);

    setArchivingSelected(true);
    setDeletingIds((prev) => new Set([...prev, ...targetIds]));

    const deletedIds = [];
    const failedIds = [];

    for (const employeeId of targetIds) {
      try {
        // Move to Trash Bin server-side.
        await trashEmployee(employeeId);
        deletedIds.push(employeeId);
      } catch (err) {
        console.error(`Failed to move employee ${employeeId} to Trash Bin:`, err);
        failedIds.push(employeeId);
      }
    }

    setEmployees((currentEmployees) =>
      currentEmployees.filter(
        (employee) => !deletedIds.includes(employee.employee_id),
      ),
    );

    setDeletingIds((prev) => {
      const next = new Set(prev);
      targetIds.forEach((employeeId) => next.delete(employeeId));
      return next;
    });

    setSelectedIds(new Set(failedIds));

    setArchivingSelected(false);

    if (failedIds.length > 0 && deletedIds.length > 0) {
      showWarning(
        `${deletedIds.length} ${deletedIds.length === 1 ? "employee moved" : "employees moved"} to the Trash Bin; ${failedIds.length} could not be moved.`,
        { key: "employee-delete" },
      );
    } else if (failedIds.length > 0) {
      showError("Could not move the selected employees to the Trash Bin. Please try again.", { key: "employee-delete" });
    } else {
      showSuccess(
        `${deletedIds.length} ${deletedIds.length === 1 ? "employee" : "employees"} moved to the Trash Bin.`,
        { key: "employee-delete" },
      );
    }
  };

  // ==========================================
  // PLANTILLA ITEM NUMBER → POSITION HISTORY
  // ==========================================
  // TABLE COLUMNS
  // ==========================================

  const columns = [
    {
      key: "full_name",
      label: "Employee Name",
      // The name column is shown but not sortable: names are ordered through
      // the First Name / Last Name options, so there is no full-name sort.
      // Display follows the active name sort: sorting by last name puts the
      // surname first, every other mode keeps "First Middle Last".
      render: (employee) =>
        sortConfig.key === "last_name"
          ? formatEmployeeNameByLastName(employee)
          : formatEmployeeName(employee),
    },

    {
      key: "plantilla_item_no",
      label: "Plantilla Item Number",
      sortable: true,
      render: (employee) => employee.plantilla_item_no,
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
      key: "sex",
      label: "Sex",
      sortable: true,
      render: (employee) => {
        const sex = employee.sex;
        if (!sex) return <EmptyStateLabel value="" />;

        // Rounded colored pill — kebab-case modifier from the value
        // (Male -> employee-badge-male, Female -> employee-badge-female).
        return (
          <span
            className={`employee-badge employee-badge-${sex.toLowerCase()}`}
          >
            {sex}
          </span>
        );
      },
    },


    {
      key: "employment_status_name",
      label: "Status",
      sortable: true,
      render: (employee) => {
        const display = getEmploymentStatusDisplay(
          employee.employment_status_name,
          Boolean(employee.employment_status_name),
        );

        // Empty states ("No service record yet") keep the placeholder look.
        if (isEmptyStateText(display)) {
          if (display === NO_SERVICE_RECORD) {
            return (
              <span className="not-specified no-service-record">
                No service
                <br />
                record yet
              </span>
            );
          }

          return <EmptyStateLabel value={display} />;
        }

        // Real statuses get the same rounded pill treatment, colored per
        // status (permanent/temporary/casual/presidential-appointment).
        return (
          <span
            className={`employee-badge employee-badge-${display
              .toLowerCase()
              .replace(/\s+/g, "-")}`}
          >
            {display === "Presidential Appointment" ? (
              <>
                Presidential
                <br />
                Appointment
              </>
            ) : (
              display
            )}
          </span>
        );
      },
    },
  ];

  // Tags cell column: rendered only when the signed-in user can view tags.
  if (canViewTags) {
    columns.unshift({
      key: "tags",
      label: "Tags",
      render: (employee) => (
        <span
          className="tag-cell-wrap"
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.stopPropagation()}
        >
          <TagDots
            tags={employee.tags || []}
            canAssign={canAssignTags}
            recordLabel={employee.full_name || "employee"}
            onOpen={(rect) =>
              setTagPicker({
                ids: [employee.employee_id],
                anchorRect: rect,
              })
            }
          />
        </span>
      ),
    });
  }

  // Keep the picker checkboxes in sync with the rows: for a bulk selection a
  // tag is checked only when EVERY selected record has it.
  const pickerSelectedTagIds = useMemo(() => {
    const idSet = new Set((tagPicker?.ids || []).map(Number));
    if (!idSet.size) return [];
    const rows = employees.filter((employee) => idSet.has(Number(employee.employee_id)));
    if (!rows.length) return [];
    let common = new Set((rows[0].tags || []).map((tag) => Number(tag.tag_id)));
    for (const row of rows.slice(1)) {
      const rowSet = new Set((row.tags || []).map((tag) => Number(tag.tag_id)));
      common = new Set([...common].filter((id) => rowSet.has(id)));
    }
    return [...common];
  }, [tagPicker, employees]);

  // Row tags always read A-Z (case-insensitive), like the shared tag list.
  const sortTagsByName = (list) =>
    [...list].sort(
      (a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base",
        }) || Number(a.tag_id) - Number(b.tag_id),
    );

  const handleTagChanged = useCallback((personnelIds, tag, assigned) => {
    const idSet = new Set((personnelIds || []).map(Number));
    if (!idSet.size || !tag) return;
    setEmployees((previous) =>
      previous.map((employee) => {
        if (!idSet.has(Number(employee.employee_id))) return employee;
        const current = Array.isArray(employee.tags) ? employee.tags : [];
        if (assigned) {
          if (current.some((item) => Number(item.tag_id) === Number(tag.tag_id))) return employee;
          return { ...employee, tags: sortTagsByName([...current, tag]) };
        }
        return {
          ...employee,
          tags: current.filter((item) => Number(item.tag_id) !== Number(tag.tag_id)),
        };
      }),
    );
  }, []);

  const openBulkTagPicker = () => {
    const ids = Array.from(selectedIds).map(Number).filter((id) => Number.isSafeInteger(id));
    if (!ids.length) return;
    const rect = document.querySelector(".bulk-bar")?.getBoundingClientRect();
    setTagPicker({
      ids,
      anchorRect: rect || { left: 16, top: 16, bottom: 16, right: 16 },
    });
  };

  // Sort options for the main "Sort by" control — derived from the
  // same column definitions so the menu can never drift from the table.
  // Sex/Status stay filter + table-header-sort only; they appear in the
  // menu while active so the control never lies about the current sort.
  // Name sorting uses the structured first/last name fields. The direction
  // control supplies A–Z / Z–A, so these two entries plus the existing
  // toggle cover all four name orderings without a second sort control.
  // The Employee Name column itself is not sortable, so no full-name sort
  // appears in this menu or on its header.
  const NAME_SORT_OPTIONS = [
    { value: "first_name", label: "First Name" },
    { value: "last_name", label: "Last Name" },
  ];

  const sortOptions = [
    ...NAME_SORT_OPTIONS,
    ...columns
      .filter(
        (column) =>
          column.sortable &&
          ((column.key !== "sex" && column.key !== "employment_status_name") ||
            column.key === sortConfig.key),
      )
      .map((column) => ({ value: column.key, label: column.label })),
  ];

  // ==========================================
  // FILTER EMPLOYEES
  // ==========================================

  // The search term and the Filters panel are NOT applied here: the API
  // already returned only the matching employees (see fetchEmployees), so
  // filtering again in the browser would only re-filter the loaded page — which
  // is exactly the bug this replaced (a filter used to see just the first 100
  // rows while the header counted the whole population).
  const filteredEmployees = employees;

  // ==========================================
  // SORTING
  //
  // Clicking a column header cycles: ascending →
  // descending → back to the backend default order
  // (surname, given name). The order is produced by
  // the database (employeeSortClause), not here: the
  // list is paginated, and sorting the loaded rows
  // would (a) only sort one page and (b) disagree with
  // the order of the pages loaded after it.
  // ==========================================

  const handleSort = (columnKey) => {
    setSortConfig((previous) => nextSortConfig(previous, columnKey));
  };

  // Main sort control (stats row) writes to the SAME sortConfig the
  // header arrows use, so both stay in sync and share one sort pass.
  const handleSortKeyChange = (key) => {
    setSortConfig((prev) => ({
      key: key || null,
      direction: prev.key === key ? prev.direction : "asc",
    }));
  };

  const handleSortDirToggle = () => {
    // With no active sort, start on the first remaining sortable column —
    // never on the (now unsortable) Employee Name column.
    setSortConfig((previous) => sortDirectionConfig(previous, "plantilla_item_no"));
  };

  // The rows arrive already ordered by the server (see listSort / the
  // employeeSortClause whitelist), so there is no sort pass here: the order of
  // a page of a sorted query cannot be reproduced locally, and re-sorting the
  // loaded rows would put them out of step with the next page.
  const sortedEmployees = filteredEmployees;

  const PAGE_SIZE = 10;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setLoadingMore(false);
  }, [search, operatingUnit, status, placeOfAssignment, sex, suspension, serviceRecord, dateAdded, sortConfig]);

  useEffect(() => {
    setVisibleCount((count) => Math.min(Math.max(PAGE_SIZE, count), Math.max(PAGE_SIZE, sortedEmployees.length || PAGE_SIZE)));
  }, [sortedEmployees.length]);

  // const visibleEmployees = useMemo(
  //   () => sortedEmployees.slice(0, Math.min(visibleCount, sortedEmployees.length)),
  //   [sortedEmployees, visibleCount],
  // );

  const loadMoreEmployees = useCallback(async () => {
    if (loadingMore || employees.length >= (dbTotalCount || employees.length)) return;
    setLoadingMore(true);
    try {
      const currentOffset = employees.length;
      const result = await getAllEmployees({
        offset: currentOffset,
        limit: PAGE_SIZE,
        q: debouncedSearch,
        filters: activeFilters,
        sort: sortBy,
        dir: sortDir,
      });
      const data = result.data || result;
      const total = result.total || data.length;

      // The chips are population-wide, so keep them in sync with this page too
      // (they can change between loads when someone adds/archives personnel).
      if (result.stats) setDbStats(result.stats);

      const newEmployeesWithSuspensions = data.map((employee) => ({
        ...employee,
        is_currently_suspended: hasCurrentSuspension(employee),
      }));

      if (total !== undefined) {
        setDbTotalCount(total);
      }

      setEmployees((prevEmployees) => {
        const existingIds = new Set(prevEmployees.map((e) => e.employee_id));
        const uniqueNew = newEmployeesWithSuspensions.filter((e) => !existingIds.has(e.employee_id));
        const updatedList = [...prevEmployees, ...uniqueNew];
        updatedList.total = total;
        return updatedList;
      });
    } catch (err) {
      console.error("Failed to load more employees:", err);
      showError("Could not load more employees. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, employees.length, dbTotalCount, debouncedSearch, activeFilters, sortBy, sortDir]);

  useEffect(() => {
    if (!loadingMore) return;
    const id = window.requestAnimationFrame(() => setLoadingMore(false));
    return () => window.cancelAnimationFrame(id);
  }, [loadingMore, visibleCount]);

  // ==========================================
  // EXPORT (PDF / XLSX)
  // ==========================================

  // Scope control: with rows selected the menu defaults to exporting exactly
  // those rows; "All in view" covers the whole filtered/sorted population.
  // The table is paginated, so the export roster is resolved from the server
  // when the dialog opens — never from the pages loaded so far.
  const [exportScope, setExportScope] = useState("selected");

  const selectedEmployees = useMemo(
    () => sortedEmployees.filter((employee) => selectedIds.has(employee.employee_id)),
    [sortedEmployees, selectedIds],
  );

  const usingSelected = selectedIds.size > 0 && exportScope === "selected";
  const scopeEmployees = usingSelected ? selectedEmployees : sortedEmployees;

  // The Service Record and Leave Record forms are exported for every employee
  // in scope — one form per employee. A single employee in scope only adds the
  // details editor, whose fields belong to that person alone.
  const singleRecordEmployee = useMemo(
    () => (scopeEmployees.length === 1 ? scopeEmployees[0] : null),
    [scopeEmployees],
  );

  const filtersActive = Boolean(
    search ||
      operatingUnit.length ||
      status.length ||
      placeOfAssignment.length ||
      sex.length ||
      suspension.length ||
      serviceRecord.length ||
      dateAdded.length,
  );

  // What the export will cover: the selected rows, the filtered view, or
  // every active employee. The counts are population-wide (`dbTotalCount`),
  // because only a page of the list is loaded in the table.
  const scopeCount = dbTotalCount || employees.length;
  const scopeNote = usingSelected
    ? `${selectedIds.size} selected ${selectedIds.size === 1 ? "employee" : "employees"}`
    : filtersActive
      ? `${scopeCount} matching active ${scopeCount === 1 ? "employee" : "employees"}`
      : `${scopeCount} active ${scopeCount === 1 ? "employee" : "employees"}`;

  // ==========================================
  // SERVICE RECORD HISTORY (for the full export)
  //
  // The Full Employee Data PDF prints each employee's official Service
  // Record form, so every employee's history is fetched from the API. The
  // cache is keyed by employee id: opening the preview and then downloading
  // reuses the same requests, and a failed fetch is retried next time.
  // ==========================================

  const serviceRecordsCache = useRef(new Map());

  // `onProgress(done, total)` is reported as each history arrives, so a
  // preview of a long list shows that the records are still loading instead
  // of a still dialog. Cached employees count immediately.
  const loadServiceRecords = useCallback(async (list, onProgress) => {
    let done = 0;
    const entries = await Promise.all(
      list.map(async (employee) => {
        const employeeId = employee.employee_id;
        const cache = serviceRecordsCache.current;

        if (!cache.has(employeeId)) {
          cache.set(
            employeeId,
            getServiceRecordHistory(employeeId).catch((error) => {
              console.error(
                `Failed to load service records for employee ${employeeId}:`,
                error,
              );
              cache.delete(employeeId);
              return [];
            }),
          );
        }

        const records = await cache.get(employeeId);
        onProgress?.(++done, list.length);
        return [employeeId, records];
      }),
    );

    return Object.fromEntries(entries);
  }, []);

  // Suspension history for the same full export. Keyed and retried like the
  // service records, so the preview and the download share one fetch.
  const suspensionCache = useRef(new Map());

  const loadSuspensionHistory = useCallback(async (list) => {
    const entries = await Promise.all(
      list.map(async (employee) => {
        const employeeId = employee.employee_id;
        const cache = suspensionCache.current;

        if (!cache.has(employeeId)) {
          cache.set(
            employeeId,
            getSuspensions(employeeId).catch((error) => {
              console.error(
                `Failed to load suspensions for employee ${employeeId}:`,
                error,
              );
              cache.delete(employeeId);
              return [];
            }),
          );
        }

        return [employeeId, await cache.get(employeeId)];
      }),
    );

    return Object.fromEntries(entries);
  }, []);

  // Leave records for the full export, keyed by employee id and retried
  // like the service records and suspensions.
  const leaveRecordsCache = useRef(new Map());
  const leaveBalanceCache = useRef(new Map());
  // The loaded ledgers, so the Leave Record year picker can tell which
  // employees have rows for the chosen year.
  const [leaveRecordsById, setLeaveRecordsById] = useState({});

  const loadLeaveRecords = useCallback(async (list, onProgress) => {
    let done = 0;
    const entries = await Promise.all(
      list.map(async (employee) => {
        const employeeId = employee.employee_id;
        const cache = leaveRecordsCache.current;

        if (!cache.has(employeeId)) {
          cache.set(
            employeeId,
            (async () => {
              try {
                const response = await getEmployeeLeaveLedger(employeeId);
                const byCode = Object.fromEntries(
                  (response?.annualOverview?.categories ?? []).map((category) => [
                    category.code,
                    category.remaining,
                  ]),
                );
                leaveBalanceCache.current.set(employeeId, {
                  vl: byCode.VL,
                  sl: byCode.SL,
                  flMl: byCode.FL_ML,
                  spl: byCode.SPL,
                  wl: byCode.WL,
                });
                const byYear = response?.recordsByYear;
                if (byYear && typeof byYear === "object") {
                  const records = Object.values(byYear).flat().filter(Boolean);
                  if (records.length) return records;
                }
                return Array.isArray(response?.records) ? response.records : [];
              } catch (error) {
                console.error(
                  `Failed to load leave records for employee ${employeeId}:`,
                  error,
                );
                cache.delete(employeeId);
                return [];
              }
            })(),
          );
        }

        const records = await cache.get(employeeId);
        onProgress?.(++done, list.length);
        return [employeeId, records];
      }),
    );

    const loaded = Object.fromEntries(entries);
    setLeaveRecordsById((previous) => {
      let changed = false;
      for (const [employeeId, records] of Object.entries(loaded)) {
        if (previous[employeeId] !== records) {
          changed = true;
          break;
        }
      }
      return changed ? { ...previous, ...loaded } : previous;
    });
    return loaded;
  }, []);

  // `list` is the employees the export covers — the picked ones for the
  // Full Employee Data export, the whole scope for the others.
  const handleExport = async (variant, format, list = exportRoster) => {
    try {
      let fileContent = null;

      // Vacant plantilla rows have no employee id, so only real employees have
      // Service Record, Suspension and Leave data to load.
      const loadable =
        variant === "full"
          ? list.filter((employee) => employee.employee_id != null)
          : list;

      // Full Employee Data carries each employee's own Service Record and
      // Suspension history in BOTH formats — the same documents the profile
      // exports, so the PDF and the workbook hold the same records.
      const [serviceRecords, suspensions, leaveRecords] =
        variant === "full"
          ? await Promise.all([
              loadServiceRecords(loadable),
              loadSuspensionHistory(loadable),
              loadLeaveRecords(loadable),
            ])
          : [null, null, null];

      const leaveBalances =
        variant === "full"
          ? Object.fromEntries(
              loadable.map((employee) => [
                employee.employee_id,
                leaveBalanceCache.current.get(employee.employee_id) ?? null,
              ]),
            )
          : null;

      if (format === "pdf") {
        fileContent = await exportEmployeeListPDF(list, variant, {
          serviceRecords,
          suspensions,
          leaveRecords,
          leaveBalances,
          templateBytes:
            variant === "core"
              ? await fetchTemplateBuffer("Export-template.pdf")
              : null,
          plantillaTemplateBytes:
            variant === "full"
              ? await fetchTemplateBuffer("PLANTILLA EMPLOYEE.pdf")
              : null,
        });
      } else if (format === "xlsx") {
        const result =
          variant === "core"
            ? await exportEmployeeDataOnlyXLSX(list)
            : await exportFullEmployeeDataXLSX(list, {
                serviceRecords,
                suspensions,
                leaveRecords,
                leaveBalances,
              });

        if (!result) return null;
        fileContent = result.bytes;
      }

      if (!fileContent) return null;

      return fileContent;
    } catch (error) {
      console.error("Export failed:", error);
      throw error;
    }
  };

  // The export categories: WHAT to export. The formats live in the preview
  // card, which opens as soon as a category is picked.
  const [exportPreview, setExportPreview] = useState(null);

  // Which employees the Full Employee Data export covers. The ids are kept
  // apart from the search query and the visible list, so searching never
  // changes the selection.
  const [exportEmployeeIds, setExportEmployeeIds] = useState([]);

  // The roster the export dialog covers. The table only holds the pages
  // loaded so far, so "All in view" resolves to the whole filtered population
  // from the server when the dialog opens; "Selected" is exactly the ticked
  // rows. Either way the dialog can never silently cap itself at the rows that
  // happen to be on screen.
  const [exportRoster, setExportRoster] = useState([]);
  const [preparingExport, setPreparingExport] = useState(false);

  // The employees the export will actually write: the ones in the roster that
  // are picked.
  const selectedExportEmployees = useMemo(
    () =>
      exportRoster.filter((employee) =>
        exportEmployeeIds.includes(employee.employee_id),
      ),
    [exportRoster, exportEmployeeIds],
  );

  // Vacant plantilla items shown after the picked employees in the Full
  // Plantilla Employee Data export (plantilla information only, the rest blank).
  const [vacantExportItems, setVacantExportItems] = useState([]);
  const fullExportEmployees = useMemo(
    () => [...selectedExportEmployees, ...vacantExportItems],
    [selectedExportEmployees, vacantExportItems],
  );

  // The Summary (core) export also appends vacant plantilla items.
  const coreExportEmployees = useMemo(
    () => [...exportRoster, ...vacantExportItems],
    [exportRoster, vacantExportItems],
  );

  // The employees the preview shows. The list is refetched every 30 seconds
  // and the records come back as new objects even when nothing changed, so
  // the preview is keyed on the DATA (its signature) — a background refresh
  // must not rebuild the document or reload the preview.
  // Full Employee Data, Service Records and Leave Records all export the
  // employees ticked in the preview's picker; the other categories cover the
  // whole scope.
  const previewEmployees = useMemo(
    () =>
      exportPreview?.categoryId === "full"
        ? fullExportEmployees
        : exportPreview?.categoryId === "core"
          ? coreExportEmployees
          : exportPreview?.categoryId === "service" ||
            exportPreview?.categoryId === "leave"
          ? selectedExportEmployees
          : exportRoster,
    [exportPreview?.categoryId, fullExportEmployees, selectedExportEmployees, exportRoster],
  );

  // The Leave Record's header and ledger. The ledger is loaded when the export
  // opens, so its key covers those rows — otherwise the preview keeps showing
  // the blank form.
  const [leaveRecordRecords, setLeaveRecordRecords] = useState([]);
  const [leaveRecordEdits, setLeaveRecordEdits] = useState(null);
  // The Leave Record export year: "all" or a specific year found in the
  // loaded ledgers. The options grow as the preview loads employees' rows.
  const [leaveExportYear, setLeaveExportYear] = useState("all");
  const [leaveExportYears, setLeaveExportYears] = useState([]);
  const rememberLeaveYears = useCallback((recordsList) => {
    const found = leaveRecordYears(recordsList);
    if (!found.length) return;
    setLeaveExportYears((previous) => {
      const merged = [...new Set([...previous, ...found])].sort((left, right) =>
        right.localeCompare(left),
      );
      return merged.join("|") === previous.join("|") ? previous : merged;
    });
  }, []);

  // Picking a year never changes the picks on its own. If the new year is
  // chosen, employees without rows in that year drop out of the selection;
  // the user picks the rest with the Select All button.
  const handleLeaveYearChange = useCallback(
    (year) => {
      const nextYear = year === "all" ? "all" : String(year);
      setLeaveExportYear(nextYear);
      if (nextYear === "all") return;
      setExportEmployeeIds((current) =>
        current.filter((employeeId) =>
          (leaveRecordsById[employeeId] || []).some(
            (record) => leaveRecordYear(record) === nextYear,
          ),
        ),
      );
    },
    [leaveRecordsById],
  );

  const leaveExportEligibleIds = useMemo(() => {
    if (
      exportPreview?.categoryId !== "leave" ||
      !leaveExportYear ||
      leaveExportYear === "all"
    ) {
      return null;
    }
    const selectedYear = String(leaveExportYear);
    return exportRoster
      .filter((employee) =>
        (leaveRecordsById[employee.employee_id] || []).some(
          (record) => leaveRecordYear(record) === selectedYear,
        ),
      )
      .map((employee) => employee.employee_id);
  }, [
    exportPreview?.categoryId,
    exportRoster,
    leaveRecordsById,
    leaveExportYear,
  ]);

  const leaveRecordPreviewKey = useMemo(
    () => previewSignature("leave", leaveRecordRecords),
    [leaveRecordRecords],
  );

  const previewKey =
    exportPreview?.categoryId === "leave"
      ? `${previewSignature("leave", previewEmployees)}|${leaveRecordPreviewKey}|${leaveExportYear}`
      : previewSignature(exportPreview?.categoryId, previewEmployees);

  // The Service Record details the HR officer may edit before the form is
  // written — they start from the employee's own values.
  const [serviceRecordDetails, setServiceRecordDetails] = useState(null);

  // The Leave Record's certification values. They start from the employee and
  // the ledger (place of assignment, the ledger's oldest date, today's date)
  // and the HR officer's edits override them.
  const leaveRecordDetails = useMemo(
    () => ({
      ...createLeaveRecordDetails(singleRecordEmployee, leaveRecordRecords),
      ...(leaveRecordEdits || {}),
    }),
    [singleRecordEmployee, leaveRecordRecords, leaveRecordEdits],
  );

  // The Leave Record needs every year of the ledger, from one request per
  // employee (the ledger endpoint returns the whole history).
  const leaveRecordOf = useCallback(async () => {
    const employee = singleRecordEmployee;
    if (!employee) return { employee: null, records: [] };
    const records = await loadLeaveRecords([employee]);
    return { employee, records: records[employee.employee_id] || [] };
  }, [singleRecordEmployee, loadLeaveRecords]);

  const openExportPreview = async (categoryId) => {
    if (scopeEmployees.length === 0) {
      showError("No employee data is available to export.", { key: "export" });
      return;
    }

    const category = exportCategories.find((item) => item.id === categoryId);
    if (!category) return;

    setPreparingExport(true);

    try {
      // "All in view" means the whole filtered population, not the loaded
      // pages: fetch it (one request up to 200, then follow the server total)
      // so the picker's "Select all" and the download cover everyone.
      let roster = scopeEmployees;
      if (!usingSelected) {
        try {
          roster = await getAllOfficialEmployeesForExport({
            q: debouncedSearch,
            filters: activeFilters,
            sort: sortBy,
            dir: sortDir,
          });
        } catch (error) {
          console.error("Failed to load the full employee list for export:", error);
          showError(
            "Could not load every employee for this export. Only the rows already loaded will be exported.",
            { key: "export" },
          );
        }
      }

      if (roster.length === 0) {
        showError("No employee data is available to export.", { key: "export" });
        return;
      }

      // A new export starts with no employee selected; the user picks people
      // with the Select All button or one by one.
      setExportRoster(roster);
      setExportEmployeeIds([]);

      // The Full Plantilla and Summary exports also list the vacant plantilla items.
      if (categoryId === "full" || categoryId === "core") {
        try {
          const vacant = await getVacantPlantillaItems();
          setVacantExportItems(Array.isArray(vacant) ? vacant : []);
        } catch (error) {
          console.error("Failed to load vacant plantilla items for export:", error);
          setVacantExportItems([]);
        }
      } else {
        setVacantExportItems([]);
      }

      if (categoryId === "service" && singleRecordEmployee) {
        setServiceRecordDetails(createServiceRecordDetails(singleRecordEmployee));
      }

      if (categoryId === "leave") {
        setLeaveExportYear("all");
        setLeaveExportYears([]);
      }

      if (categoryId === "leave" && singleRecordEmployee) {
        // Start from the employee alone, then let the ledger supply the first
        // day of service once it loads (the preview key rebuilds the document).
        setLeaveRecordEdits(null);
        setLeaveRecordRecords([]);
        leaveRecordOf()
          .then(({ records }) => {
            setLeaveRecordRecords(records);
            rememberLeaveYears(records);
          })
          .catch(() => setLeaveRecordRecords([]));
      }

      setExportPreview({
        categoryId,
        title: `Export ${category.label}`,
        formats: category.items.map((item) => item.key),
        formatHints: Object.fromEntries(
          category.items.map((item) => [item.key, item.hint]),
        ),
      });
    } finally {
      setPreparingExport(false);
    }
  };

  // One employee's Service Record form, with its history fetched on demand so
  // the file matches what the profile's Service Record table shows. Several
  // employees go through recordSetExport instead.
  const serviceRecordOf = useCallback(async () => {
    const employee = singleRecordEmployee;
    if (!employee) return { employee: null, records: [] };
    let records = [];
    try {
      records = await getServiceRecordHistory(employee.employee_id);
    } catch (err) {
      console.error("Failed to load service records for export:", err);
    }
    return { employee, records };
  }, [singleRecordEmployee]);

  // The previews are the very documents the downloads write — the
  // multi-employee ones capped at PREVIEW_FORM_LIMIT forms (unless the user
  // asked for all of them) and reporting their progress, so a long export
  // stays responsive and previewable. Only the forms the preview will draw
  // have their histories fetched; a 100-employee selection must not make 100
  // requests before the first page appears.
  const buildExportPreviewPdf = useCallback(
    async (onProgress, { previewAll = false } = {}) => {
      // One employee keeps the editable details and that person's own form;
      // several produce one form per employee, joined in the picker's order.
      if (exportPreview?.categoryId === "service") {
        if (singleRecordEmployee) {
          const { employee, records } = await serviceRecordOf();
          return exportEmployeeServiceRecordsPDF(employee, records, {
            save: false,
            details: serviceRecordDetails,
          });
        }

        const limit = previewAll
          ? selectedExportEmployees.length
          : PREVIEW_FORM_LIMIT;
        const shown = selectedExportEmployees.slice(0, limit);
        const records = await loadServiceRecords(shown, (done, total) =>
          onProgress?.(done, total, "loading"),
        );
        return buildServiceRecordSetPreview(selectedExportEmployees, records, {
          limit,
          onProgress,
        });
      }

      if (exportPreview?.categoryId === "leave") {
        if (singleRecordEmployee) {
          const { employee, records } = await leaveRecordOf();
          rememberLeaveYears(records);
          if (
            leaveExportYear !== "all" &&
            leaveRecordsForYear(records, leaveExportYear).length === 0
          ) {
            return {
              empty: true,
              message: `This employee has no leave records for ${leaveExportYear}. Pick another year or All years.`,
            };
          }
          return exportEmployeeLeaveRecordsPDF(employee, records, {
            save: false,
            details: leaveRecordDetails,
            year: leaveExportYear,
          });
        }

        const limit = previewAll
          ? selectedExportEmployees.length
          : PREVIEW_FORM_LIMIT;
        // Load every selected ledger so the year list covers every selected
        // employee, not only the first forms the preview draws.
        const records = await loadLeaveRecords(
          selectedExportEmployees,
          (done, total) => onProgress?.(done, total, "loading"),
        );
        rememberLeaveYears(Object.values(records).flat());
        return buildLeaveRecordSetPreview(selectedExportEmployees, records, {
          limit,
          onProgress,
          year: leaveExportYear,
        });
      }

      // Full Plantilla Employee Data writes one table row per employee (plus
      // the vacant plantilla items), so its preview is capped like the record
      // sets: 25 rows until the user asks for all of them, and the download
      // always carries the whole selection.
      if (exportPreview?.categoryId === "full") {
        const total = fullExportEmployees.length;
        const limit = previewAll ? total : PREVIEW_FORM_LIMIT;
        const shown = fullExportEmployees.slice(0, limit);
        const shownEmployees = shown.filter(
          (employee) => employee.employee_id != null,
        );

        const [serviceRecords, suspensions, leaveRecords] = await Promise.all([
          loadServiceRecords(shownEmployees, (done, count) =>
            onProgress?.(done, count, "loading"),
          ),
          loadSuspensionHistory(shownEmployees),
          loadLeaveRecords(shownEmployees),
        ]);

        const blob = await exportEmployeeListPDF(shown, "full", {
          save: false,
          serviceRecords,
          suspensions,
          leaveRecords,
          leaveBalances: Object.fromEntries(
            shownEmployees.map((employee) => [
              employee.employee_id,
              leaveBalanceCache.current.get(employee.employee_id) ?? null,
            ]),
          ),
          plantillaTemplateBytes: await fetchTemplateBuffer(
            "PLANTILLA EMPLOYEE.pdf",
          ),
          onProgress: (done, count) =>
            onProgress?.(done, count, "building"),
        });

        if (!blob) return null;

        return {
          blob,
          shown: shown.length,
          total,
          note:
            shown.length < total
              ? `Preview shows the first ${shown.length} of ${total} employee records. Downloading will include all ${total}.`
              : "",
        };
      }

      return exportEmployeeListPDF(coreExportEmployees, "core", {
        save: false,
        templateBytes: await fetchTemplateBuffer("Export-template.pdf"),
      });
    },
    [
      exportPreview,
      exportRoster,
      fullExportEmployees,
      selectedExportEmployees,
      singleRecordEmployee,
      serviceRecordOf,
      serviceRecordDetails,
      leaveRecordOf,
      leaveRecordDetails,
      leaveExportYear,
      rememberLeaveYears,
      loadServiceRecords,
      loadSuspensionHistory,
      loadLeaveRecords,
    ],
  );

  // The XLSX preview: the workbook's own cells.
  const buildExportPreviewXlsx = useCallback(async () => {
    if (exportPreview?.categoryId === "service") {
      if (singleRecordEmployee) {
        const { employee, records } = await serviceRecordOf();
        return buildServiceRecordXLSXPreview(employee, records, {
          details: serviceRecordDetails,
        });
      }

      const records = await loadServiceRecords(
        selectedExportEmployees.slice(0, PREVIEW_FORM_LIMIT),
      );
      const result = await buildServiceRecordSetXLSXPreview(
        selectedExportEmployees,
        records,
      );
      return result
        ? { ...workbookSheetsPreview(result.bytes), note: result.note }
        : null;
    }

    if (exportPreview?.categoryId === "leave") {
      if (singleRecordEmployee) {
        const { employee, records } = await leaveRecordOf();
        rememberLeaveYears(records);
        if (
          leaveExportYear !== "all" &&
          leaveRecordsForYear(records, leaveExportYear).length === 0
        ) {
          return {
            empty: true,
            message: `This employee has no leave records for ${leaveExportYear}. Pick another year or All years.`,
          };
        }
        return buildLeaveRecordXLSXPreview(employee, records, {
          details: leaveRecordDetails,
          year: leaveExportYear,
        });
      }

      const records = await loadLeaveRecords(selectedExportEmployees);
      rememberLeaveYears(Object.values(records).flat());
      const result = await buildLeaveRecordSetXLSXPreview(
        selectedExportEmployees,
        records,
        { year: leaveExportYear },
      );
      if (result?.empty) {
        return { empty: true, message: result.message };
      }
      return result
        ? { ...workbookSheetsPreview(result.bytes), note: result.note }
        : null;
    }

    // Full Employee Data is the profile's documents per employee — the very
    // workbook the download writes, one sheet per document.
    if (exportPreview?.categoryId === "full") {
      const [serviceRecords, suspensions, leaveRecords] = await Promise.all([
        loadServiceRecords(selectedExportEmployees),
        loadSuspensionHistory(selectedExportEmployees),
        loadLeaveRecords(selectedExportEmployees),
      ]);

      return fullEmployeeDataXlsxPreview(fullExportEmployees, {
        serviceRecords,
        suspensions,
        leaveRecords,
        leaveBalances: Object.fromEntries(
          selectedExportEmployees.map((employee) => [
            employee.employee_id,
            leaveBalanceCache.current.get(employee.employee_id) ?? null,
          ]),
        ),
      });
    }

    const template = await fetchTemplateBuffer(DATA_ONLY_TEMPLATE_NAME);
    return xlsxWorkbookPreview(
      await buildEmployeeDataOnlyXLSX(template, coreExportEmployees),
    );
  }, [
    exportPreview,
    exportRoster,
    fullExportEmployees,
    selectedExportEmployees,
    singleRecordEmployee,
    serviceRecordOf,
    serviceRecordDetails,
    leaveRecordOf,
    leaveRecordDetails,
    leaveExportYear,
    rememberLeaveYears,
    loadServiceRecords,
    loadSuspensionHistory,
    loadLeaveRecords,
  ]);

  // The download handler per format: the modal calls the one for the format
  // the user picked.
  const downloadExportPreview = async (format) => {
    if (exportPreview?.categoryId === "service") {
      if (singleRecordEmployee) {
        const { employee, records } = await serviceRecordOf();

        if (format === "pdf") {
          return await exportEmployeeServiceRecordsPDF(employee, records, {
            details: serviceRecordDetails,
          });
        }
        if (format === "xlsx") {
          return await exportEmployeeServiceRecordsXLSX(employee, records, {
            details: serviceRecordDetails,
          });
        }
        return null;
      }

      const records = await loadServiceRecords(selectedExportEmployees);

      if (format === "pdf") {
        return await exportServiceRecordSetPDF(
          selectedExportEmployees,
          records,
        );
      }
      if (format === "xlsx") {
        return await exportServiceRecordSetXLSX(
          selectedExportEmployees,
          records,
        );
      }
      return null;
    }

    if (exportPreview?.categoryId === "leave") {
      if (singleRecordEmployee) {
        const { employee, records } = await leaveRecordOf();
        rememberLeaveYears(records);
        if (
          leaveExportYear !== "all" &&
          leaveRecordsForYear(records, leaveExportYear).length === 0
        ) {
          showError(
            `This employee has no leave records for ${leaveExportYear}.`,
            { key: "export" },
          );
          return null;
        }

        if (format === "pdf") {
          return await exportEmployeeLeaveRecordsPDF(employee, records, {
            details: leaveRecordDetails,
            year: leaveExportYear,
          });
        }
        if (format === "xlsx") {
          return await exportEmployeeLeaveRecordsXLSX(employee, records, {
            details: leaveRecordDetails,
            year: leaveExportYear,
          });
        }
        return null;
      }

      const records = await loadLeaveRecords(selectedExportEmployees);
      rememberLeaveYears(Object.values(records).flat());
      if (
        leaveExportYear !== "all" &&
        leaveRecordSetForYear(selectedExportEmployees, records, leaveExportYear)
          .employees.length === 0
      ) {
        showError(
          `No selected employee has leave records for ${leaveExportYear}.`,
          { key: "export" },
        );
        return null;
      }

      if (format === "pdf") {
        return await exportLeaveRecordSetPDF(selectedExportEmployees, records, {
          year: leaveExportYear,
        });
      }
      if (format === "xlsx") {
        return await exportLeaveRecordSetXLSX(selectedExportEmployees, records, {
          year: leaveExportYear,
        });
      }
      return null;
    }

    const variant = exportPreview?.categoryId === "full" ? "full" : "core";
    const list =
      variant === "full"
        ? fullExportEmployees
        : variant === "core"
          ? coreExportEmployees
          : exportRoster;

    const result = await handleExport(variant, format, list);
    return result ? { exported: true } : null;
  };

  // The export menu: four categories, each expanding into its formats. The
  // Service Record and Leave Record categories write one form per employee in
  // scope, so they are available for any non-empty scope.
  const serviceRecordAvailable = scopeEmployees.length > 0;

  const exportCategories = buildExportCategories({
    scopeNote,
    serviceRecordAvailable,
    leaveRecordAvailable: serviceRecordAvailable,
  }).map((category) => ({
    ...category,
    onClick: () => openExportPreview(category.id),
  }));

  // Solo export — fired from the per-row context menu. Loads the
  // employee's service-record + suspension history first, then writes the
  // very documents the Employee Profile's "All Data" export writes —
  // Personal Information, the official Service Record form and the Suspension
  // Records document — so both pages produce the same report.
  const handleExportEmployee = async (employee) => {
    const related = { serviceRecords: [], suspensions: [] };
    try {
      const [serviceRecords, suspensions] = await Promise.all([
        getServiceRecordHistory(employee.employee_id),
        getSuspensions(employee.employee_id),
      ]);
      related.serviceRecords = serviceRecords;
      related.suspensions = suspensions;
    } catch {
      // Falls back to the row data alone when history is unavailable.
    }

    try {
      const blob = await exportEmployeeProfileAllDataPDF(employee, related);
      if (!blob) return;

      showSuccess("Employee data exported successfully.", { key: "export" });
    } catch (error) {
      console.error("Export failed:", error);
      showError("Could not export employee data. Please try again.", { key: "export" });
    }
  };

  // ==========================================
  // SELECTION
  //
  // Toggling "select all" only affects the rows
  // currently visible, so a filtered view never
  // silently archives records the user can't see.
  // ==========================================

  const toggleSelect = (employeeId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);

      if (next.has(employeeId)) {
        next.delete(employeeId);
      } else {
        next.add(employeeId);
      }

      return next;
    });
  };

  const toggleSelectAll = (shouldSelect) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);

      filteredEmployees.forEach((employee) => {
        if (shouldSelect) {
          next.add(employee.employee_id);
        } else {
          next.delete(employee.employee_id);
        }
      });

      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const selectedCount = selectedIds.size;

  // ==========================================
  // TOTAL EMPLOYEE COUNT
  //
  // This is based on ALL employees,
  // not the filtered result.
  // ==========================================

  // The header badge shows the whole official population, so it stays at 135
  // (or whatever the population is) even while searching/filtering. The
  // filtered count is still kept in dbTotalCount for pagination/load-more.
  // dbStats is populated after the first fetch; employeeStats is defined further
  // down, so read the population total straight from dbStats here.
  const totalEmployees =
    typeof dbStats?.total === 'number'
      ? dbStats.total
      : (dbTotalCount || employees.total || employees.length);

  // ==========================================
  // SEX & STATUS BREAKDOWN
  //
  // Counted by the DATABASE over the whole
  // official population, not over the rows
  // this browser happens to hold: the list is
  // paginated, so counting rendered rows made
  // every chip under-report. The loaded rows are
  // only a fallback for an older backend that
  // sends no `stats`.
  // ==========================================

  const loadedEmployeeStats = useMemo(() => {
    const bySex = { Male: 0, Female: 0 };

    const byStatus = {};

    employees.forEach((employee) => {
      if (employee.sex === "Male") {
        bySex.Male += 1;
      } else if (employee.sex === "Female") {
        bySex.Female += 1;
      }

      const statusName = employee.employment_status_name;

      if (statusName) {
        byStatus[statusName] = (byStatus[statusName] || 0) + 1;
      }
    });

    return { bySex, byStatus };
  }, [employees]);

  const employeeStats = useMemo(
    () =>
      dbStats
        ? {
            bySex: {
              Male: dbStats.bySex?.Male || 0,
              Female: dbStats.bySex?.Female || 0,
            },
            byStatus: dbStats.byStatus || {},
            total: typeof dbStats.total === 'number' ? dbStats.total : null,
          }
        : { ...loadedEmployeeStats, total: null },
    [dbStats, loadedEmployeeStats],
  );

  // ==========================================
  // STATUS BREAKDOWN, ORDERED
  //
  // Ordered using statusOptions (from the
  // dropdown API) instead of Object.keys()
  // so a status with 0 employees still shows
  // up instead of silently disappearing.
  // ==========================================

  const statusStats = statusOptions.map((option) => ({
    label: option.employment_status_name,
    count: employeeStats.byStatus[option.employment_status_name] || 0,
  }));

  // Whitelist for the Employment Status stats row only. New statuses stay
  // hidden until added here; toolbar filters and badges use the full list.
  const VISIBLE_STATUS_STATS = [
    "permanent",
    "presidential appointment",
    "temporary",
  ];

  const visibleStatusStats = statusStats.filter((stat) =>
    VISIBLE_STATUS_STATS.includes(stat.label?.trim().toLowerCase()),
  );

  // ==========================================
  // EMPLOYEE ADDED
  // ==========================================

  const handleEmployeeAdded = () => {
    fetchEmployees();
  };

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <>
      <Helmet>
        <title>Plantilla Employees | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="employees-page-shell">
        <div className="employees-page-header">
          <h1 className="employees-page-title">
            <span>Plantilla Employees</span>

            <span className="employees-total-number">{totalEmployees}</span>
          </h1>

          {/* Export / Add stay hidden until the first load finishes so no
              record action can fire against an empty list. */}
          {!loading && (
            <div className="employees-page-actions">
              <ExportMenu
                label="Export"
                categories={exportCategories}
                busy={preparingExport}
                scope={
                  selectedIds.size > 0
                    ? {
                        options: [
                          { value: "selected", label: `Selected (${selectedIds.size})` },
                          { value: "all", label: `All in view (${scopeCount})` },
                        ],
                        value: exportScope,
                        onChange: setExportScope,
                      }
                    : null
                }
              />

              <button
                type="button"
                className="add-employee-btn"
                onClick={() => setIsOpen(true)}
              >
                <Plus size={17} strokeWidth={2.5} />
                <span>Add Plantilla Personnel</span>
              </button>
            </div>
          )}
        </div>

          {/* ====================================
            SEX & STATUS STATS
        ==================================== */}

          <div className="employees-stats-row">
            <button
              type="button"
              className={
                "stat-chip stat-chip-male" +
                (sex.includes("Male") ? " stat-chip-active" : "")
              }
              title={
                sex.includes("Male")
                  ? "Click to remove Male filter"
                  : "Filter by Male"
              }
              onClick={() => setSex(sex.includes("Male") ? [] : ["Male"])}
            >
              <span className="stat-chip-label">Male</span>
              <span className="stat-chip-value">
                {employeeStats.bySex.Male}
              </span>
            </button>

            <button
              type="button"
              className={
                "stat-chip stat-chip-female" +
                (sex.includes("Female") ? " stat-chip-active" : "")
              }
              title={
                sex.includes("Female")
                  ? "Click to remove Female filter"
                  : "Filter by Female"
              }
              onClick={() => setSex(sex.includes("Female") ? [] : ["Female"])}
            >
              <span className="stat-chip-label">Female</span>
              <span className="stat-chip-value">
                {employeeStats.bySex.Female}
              </span>
            </button>

            {visibleStatusStats.map((stat) => {
              const isActive = status.includes(stat.label);
              return (
                <button
                  type="button"
                  className={
                    "stat-chip stat-chip-status" +
                    (isActive ? " stat-chip-active" : "")
                  }
                  key={stat.label}
                  title={
                    isActive
                      ? `Click to remove ${stat.label} filter`
                      : `Filter by ${stat.label}`
                  }
                  onClick={() => setStatus(isActive ? [] : [stat.label])}
                >
                  <span className="stat-chip-label">{cleanDisplayLabel(stat.label)}</span>
                  <span className="stat-chip-value">{stat.count}</span>
                </button>
              );
            })}

            {/* ====================================
              MAIN SORT CONTROL — far right of the stats row.
              Drives the same sortConfig as the table header arrows.
          ==================================== */}

            <SortDropdown
              options={sortOptions}
              sortConfig={sortConfig}
              onSortKeyChange={handleSortKeyChange}
              onSortDirToggle={handleSortDirToggle}
            />
          </div>

          {/* ====================================
            EMPLOYEE PAGE
        ==================================== */}

          <div className="employees-page">
            <EmployeeToolbar
              search={search}
              setSearch={setSearch}
              operatingUnit={operatingUnit}
              setOperatingUnit={setOperatingUnit}
              status={status}
              setStatus={setStatus}
              placeOfAssignment={placeOfAssignment}
              setPlaceOfAssignment={setPlaceOfAssignment}
              sex={sex}
              setSex={setSex}
              civilStatus={civilStatus}
              setCivilStatus={setCivilStatus}
              suspension={suspension}
              setSuspension={setSuspension}
              serviceRecord={serviceRecord}
              setServiceRecord={setServiceRecord}
              tagFilter={tagFilter}
              setTagFilter={setTagFilter}
              tagOptions={allTags}
              dateAdded={dateAdded}
              setDateAdded={setDateAdded}
              operatingUnitOptions={operatingUnitOptions}
              statusOptions={statusOptions}
              placeOfAssignmentOptions={placeOfAssignmentOptions}
              onAddEmployee={() => setIsOpen(true)}
            />

            {/* ==================================
                BULK ACTION BAR — floating bottom bar
            ================================== */}

            <BulkActionBar
              open={!loading && selectedCount > 0}
              count={selectedCount}
              itemLabel="employee record"
              itemLabelPlural="employee records"
              onClear={clearSelection}
              busy={archivingSelected}
              actions={[
                {
                  icon: Tag,
                  label: "Tag",
                  disabled: !canAssignTags,
                  onClick: openBulkTagPicker,
                },
                {
                  icon: Archive,
                  label: "Archive",
                  className: "bulk-bar-archive-btn",
                  onClick: () => setBulkArchiveOpen(true),
                },
                {
                  icon: Trash2,
                  label: "Move to Trash",
                  className: "bulk-bar-destructive",
                  onClick: () => setBulkDeleteOpen(true),
                },
              ]}
            />

            {/* ==================================
              ERROR
          ================================== */}

            {loading ? (
              <PageLoader message="Loading Plantilla records..." />
            ) : error ? (
              <LoadStateMessage
                variant="error"
                title="Couldn't load employees"
                detail={error}
              />
            ) : (
              <EmployeeTable
                columns={columns}
                data={sortedEmployees}
                loading={loading}
                sortConfig={sortConfig}
                onSort={handleSort}
                onDelete={(employee) => {
                  setEmployeeToDelete(employee);
                  setShowDeleteConfirm(true);
                }}
                onArchive={(employee) => {
                  setEmployeeToArchive(employee);
                  setShowArchiveRowConfirm(true);
                }}
                onExport={handleExportEmployee}
                deletingIds={deletingIds}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleSelectAll={toggleSelectAll}
                hasMore={employees.length < (dbTotalCount || employees.length)}
                onLoadMore={loadMoreEmployees}
                loadingMore={loadingMore}
              />
            )}

            {/* ==================================
              EXPORT PREVIEW MODAL — the Employee Profile
              page's modal: the PDF is shown before it is
              downloaded.
          ================================== */}

            {exportPreview && (
              <ExportPreviewModal
                title={exportPreview.title}
                formats={exportPreview.formats}
                formatHints={exportPreview.formatHints}
                previewKey={previewKey}
                buildPdf={buildExportPreviewPdf}
                buildXlsxPreview={buildExportPreviewXlsx}
                leaveYear={exportPreview.categoryId === "leave" ? leaveExportYear : "all"}
                onLeaveYearChange={
                  exportPreview.categoryId === "leave" ? handleLeaveYearChange : null
                }
                leaveYearOptions={
                  exportPreview.categoryId === "leave" ? leaveExportYears : []
                }
                onDownload={{
                  pdf: () => downloadExportPreview("pdf"),
                  xlsx: () => downloadExportPreview("xlsx"),
                }}
                alwaysShowPdf={false}
                previewNoun={
                  exportPreview.categoryId === "full"
                    ? "employee records"
                    : "employee forms"
                }
                employeeSelection={
                  exportPreview.categoryId === "full" ||
                  exportPreview.categoryId === "service" ||
                  exportPreview.categoryId === "leave"
                    ? {
                        employees: exportRoster,
                        selectedIds: exportEmployeeIds,
                        onSelectedIdsChange: setExportEmployeeIds,
                        eligibleIds:
                          exportPreview.categoryId === "leave"
                            ? leaveExportEligibleIds
                            : null,
                        restrictionNote:
                          exportPreview.categoryId === "leave" &&
                          leaveExportYear !== "all"
                            ? `Only employees with leave records in ${leaveExportYear} can be selected.`
                            : undefined,
                        ineligibleHint:
                          exportPreview.categoryId === "leave" &&
                          leaveExportYear !== "all"
                            ? `No leave records in ${leaveExportYear}`
                            : undefined,
                      }
                    : null
                }
                details={
                  // The details belong to one person, so they are offered only
                  // when the export is about exactly one employee.
                  singleRecordEmployee &&
                  exportPreview.categoryId === "service" &&
                  serviceRecordDetails
                    ? {
                        fields: SERVICE_RECORD_DETAIL_FIELDS,
                        values: serviceRecordDetails,
                        onChange: setServiceRecordDetails,
                      }
                    : singleRecordEmployee &&
                        exportPreview.categoryId === "leave"
                      ? {
                          fields: LEAVE_RECORD_DETAIL_FIELDS,
                          values: leaveRecordDetails,
                          onChange: setLeaveRecordEdits,
                        }
                      : null
                }
                onClose={() => setExportPreview(null)}
              />
            )}

            {/* ==================================
              ADD EMPLOYEE FORM
          ================================== */}

            {isOpen && (
              <AddForm
                onClose={() => setIsOpen(false)}
                onEmployeeAdded={handleEmployeeAdded}
              />
            )}

            {/* ==================================
              DELETE CONFIRMATION — single row via
              the hover trash icon. Simple confirm
              (no type-to-confirm for one record).
          ================================== */}

            <ConfirmDialog
              open={showDeleteConfirm}
              title="Move this record to the Trash Bin?"
              subject={employeeToDelete?.full_name}
              message={
                employeeToDelete
                  ? `${employeeToDelete.full_name || "This record"} will be moved to the Trash Bin. You can restore it later, or delete it permanently from there.`
                  : ""
              }
              confirmLabel="Move to Trash"
              cancelLabel="Cancel"
              danger
              busy={false}
              onConfirm={() => {
                if (employeeToDelete) {
                  handleDeleteEmployee(employeeToDelete.employee_id);
                }
                setShowDeleteConfirm(false);
                setEmployeeToDelete(null);
              }}
              onCancel={() => {
                setShowDeleteConfirm(false);
                setEmployeeToDelete(null);
              }}
            />

            {/* ==================================
              ARCHIVE CONFIRMATION — single row
              via the hover archive icon.
              Preserves the record as historical
              data; restorable from the Archive
              page. Not a delete.
          ================================== */}

            <ConfirmDialog
              open={showArchiveRowConfirm}
              title={`Archive ${employeeToArchive?.full_name ?? "employee"}?`}
              subject={employeeToArchive?.full_name}
              message={
                employeeToArchive
                  ? `${employeeToArchive.full_name} will be moved to the Archive. All information and service history are preserved, and the record can be restored to the active list at any time.`
                  : ""
              }
              confirmLabel="Archive"
              cancelLabel="Cancel"
              danger={false}
              busy={archivingRow}
              onConfirm={() => {
                if (employeeToArchive) {
                  handleArchiveEmployee(employeeToArchive.employee_id);
                }
              }}
              onCancel={() => {
                setShowArchiveRowConfirm(false);
                setEmployeeToArchive(null);
              }}
            />

            {/* ==================================
              BULK DELETE VERIFICATION — moves the
              selected records to the TRASH BIN.
              Type-to-confirm, so a multi-record
              action can't fire by accident.
          ================================== */}

            <ArchiveConfirmDialog
              open={bulkDeleteOpen}
              count={selectedCount}
              itemLabel="employee record"
              itemLabelPlural="employee records"
              title="Move selected records to the Trash Bin?"
              bodyText={`${selectedCount} ${selectedCount === 1 ? "record" : "records"} will be moved to the Trash Bin. You can restore them later, or delete them permanently from there.`}
              confirmWord="trash"
              confirmLabel="Move to Trash"
              badgeLabel="TRASH"
              busyLabel="Moving to Trash…"
              actionType="delete"
              busy={archivingSelected}
              onConfirm={async () => {
                await confirmBulkDelete();
                setBulkDeleteOpen(false);
              }}
              onCancel={() => setBulkDeleteOpen(false)}
            />

            {/* ==================================
              BULK ARCHIVE VERIFICATION — moves the
              selected records to the Archive.
              Type-to-confirm, so a multi-record
              action can't fire by accident.
          ================================== */}

            <ArchiveConfirmDialog
              open={bulkArchiveOpen}
              count={selectedCount}
              itemLabel="employee record"
              itemLabelPlural="employee records"
              title="Archive selected records?"
              bodyText={`${selectedCount} ${selectedCount === 1 ? "record" : "records"} will be moved to the Archive. All information and service history are preserved, and the records can be restored at any time.`}
              confirmWord="archive"
              confirmLabel="Archive"
              busyLabel="Archiving…"
              actionType="archive"
              busy={archivingSelected}
              onConfirm={async () => {
                await confirmBulkArchive();
                setBulkArchiveOpen(false);
              }}
                              onCancel={() => setBulkArchiveOpen(false)}
            />

            {tagPicker && (
              <TagPicker
                open
                anchorRect={tagPicker.anchorRect}
                personnelIds={tagPicker.ids}
                selectedTagIds={pickerSelectedTagIds}
                onChanged={handleTagChanged}
                onClose={() => setTagPicker(null)}
              />
            )}
          </div>
        </div>

    </>
  );
}
