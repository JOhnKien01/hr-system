import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Plus, Trash2, Archive, FileClock, Tag } from "lucide-react";

import ContractofServiceToolbar from "../components/contracts/ContractofServiceToolbar";
import ContractofServiceTable from "../components/contracts/ContractofServiceTable";
import ContractServiceAddForm from "../components/contracts/ContractServiceAddForm";
import ArchiveConfirmDialog from "../components/archive/ArchiveConfirmDialog";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import BulkActionBar from "../components/ui/BulkActionBar";
import TagPicker from "../components/tags/TagPicker";
import { useTags } from "../context/tags";
import BulkContractRenewalModal from "../components/contracts/BulkContractRenewalModal";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import SortDropdown from "../components/ui/SortDropdown";
import ExportMenu from "../components/ui/ExportMenu";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";

import { getContractEmployees } from "../api/contractApi";
import {
  contractDataXlsxPreview,
  contractFullXlsxPreview,
  contractListFileName,
  exportContractDataXLSX,
  exportContractFullXLSX,
  exportContractListPDF,
} from "../utils/employeeExport";
import {
  buildRecordListRows,
  CONTRACT_LIST_COLUMNS,
  exportRecordListPDF,
  recordListFileName,
} from "../utils/recordListExport";
import { matchesTin } from "../utils/tin";
import { compareEmployeeNames } from "../utils/display";
import {
  getContractExpiration,
  matchesExpirationFilter,
} from "../utils/contractExpiration";
import usePhilippineToday from "../hooks/usePhilippineToday";
import { showError, showSuccess, showWarning } from "../utils/toast";
import { useRegisterRefresh } from "../context/RefreshContext";
import {
  nextSortConfig,
  sortDirectionConfig,
  sortRecords,
} from "../utils/tableSort";
import { archiveEmployee, trashEmployee } from "../api/recordStateApi";

import "../styles/pages/ContractofService.css";

// =========================================================
// CONTRACT OF SERVICE PAGE — database-backed
//
// Rows come from GET /employees/contract (personnel with
// employment_type = 'Contract' joined with contract dates
// and Job Order / Contract of Service type). Delete sends
// the shared trash endpoint, so a deleted contract lands in
// the Trash Bin and can be restored from there.
// =========================================================

function inTimeBucket(dateStr, bucket) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  const startOfWeek = (date) => {
    const x = new Date(date);
    const day = x.getDay();
    const diff = (day + 6) % 7;
    x.setDate(x.getDate() - diff);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  switch (bucket) {
    case "this_week": {
      const start = startOfWeek(now);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      return d >= start && d < end;
    }
    case "last_week": {
      const thisStart = startOfWeek(now);
      const lastStart = new Date(thisStart);
      lastStart.setDate(lastStart.getDate() - 7);
      return d >= lastStart && d < thisStart;
    }
    case "this_month":
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    case "last_month": {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return d.getFullYear() === lm.getFullYear() && d.getMonth() === lm.getMonth();
    }
    case "this_year":
      return d.getFullYear() === now.getFullYear();
    case "last_year":
      return d.getFullYear() === now.getFullYear() - 1;
    default:
      return false;
  }
}

export default function ContractOfService() {
  const location = useLocation();
  // Returning from a profile restores the prior filters instead of resetting them.
  const restored = location.state?.listState || {};

  // ── DATA ──
  const [contracts, setContracts] = useState([]);
  const [dbTotalCount, setDbTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Personnel tags: shared tag list + the open row/bulk picker.
  const {
    tags: allTags,
    listVersion,
    canView: canViewTags,
    canAssign: canAssignTags,
  } = useTags();
  const [tagPicker, setTagPicker] = useState(null);

  // ── MULTI-SELECT (bulk archive / delete) ──
  // selectedIds holds every checked contract.
  // The bulk bar only appears once at least one row is checked.
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  // Single-row delete/archive (hover icons) open the simple confirm dialog.
  const [contractToDelete, setContractToDelete] = useState(null);
  const [contractToArchive, setContractToArchive] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk (multi-select) delete/archive use the shared type-to-confirm dialog.
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkArchiveOpen, setBulkArchiveOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Bulk renewal opens the existing single-renewal flow once per selected
  // contract. Nothing is written until the renewal modal is confirmed.
  const [bulkRenewalOpen, setBulkRenewalOpen] = useState(false);

  // Load contract employees from the database.
  //
  // `silent` refreshes the records WITHOUT swapping the table for the initial
  // loading state and without clearing the list on failure — used after a
  // successful add so the page keeps its title, filters and layout.
  // Resolves to true when the list was re-read, false when the read failed.
  const loadContracts = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);

    try {
      const data = await getContractEmployees();
      data.total = data.total;
      setContracts(data);
      if (data.total !== undefined) {
        setDbTotalCount(data.total);
      }
      setError(null);
      return true;
    } catch (err) {
      if (!silent) setError(err.message);
      return false;
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadContracts();
  }, [loadContracts]);

  useRegisterRefresh("contracts", loadContracts);

  // ── SELECTION HANDLERS ──
  const toggleSelect = (employeeId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (prev.size === filteredContracts.length) return new Set();
      return new Set(filteredContracts.map((c) => c.employee_id));
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  // Called by the bulk renewal modal after a run finishes. Successful records
  // are already renewed on the server, so they leave the selection and the
  // active list is re-read; failed records stay selected for a retry.
  const handleBulkRenewalProcessed = useCallback(
    ({ successfulIds = [], successCount = 0, failedCount = 0 }) => {
      if (successfulIds.length) {
        setSelectedIds((previous) => {
          const next = new Set(previous);
          successfulIds.forEach((employeeId) => next.delete(employeeId));
          return next;
        });
      }

      // Silent refresh: the new dates, types and page counts come from the
      // server, while search and filters (component state) stay as they are.
      loadContracts({ silent: true });

      if (successCount > 0 && failedCount === 0) {
        showSuccess(
          `${successCount} ${successCount === 1 ? "contract" : "contracts"} renewed successfully.`,
          { key: "contract-renew" },
        );
      } else if (successCount > 0) {
        showWarning(
          `${successCount} renewed; ${failedCount} could not be renewed. Review the results for details.`,
          { key: "contract-renew" },
        );
      } else if (failedCount > 0) {
        showError(
          "No contracts were renewed. Review the results and retry the failed records.",
          { key: "contract-renew" },
        );
      }
    },
    [loadContracts],
  );

  // ── BULK ARCHIVE ──
  const handleBulkArchive = async () => {
    const targetIds = Array.from(selectedIds);
    if (!targetIds.length) return;

    setBulkBusy(true);
    const archivedIds = [];

    for (const employeeId of targetIds) {
      try {
        await archiveEmployee(employeeId);
        archivedIds.push(employeeId);
      } catch (err) {
        console.error(`Failed to archive contract ${employeeId}:`, err);
      }
    }

    const failedIds = targetIds.filter((id) => !archivedIds.includes(id));

    setContracts((prev) =>
      prev.filter((c) => !archivedIds.includes(c.employee_id))
    );
    clearSelection();
    setBulkBusy(false);

    if (failedIds.length > 0 && archivedIds.length > 0) {
      showWarning(
        `${archivedIds.length} ${archivedIds.length === 1 ? "contract archived" : "contracts archived"}; ${failedIds.length} could not be archived.`,
        { key: "contract-archive" },
      );
    } else if (failedIds.length > 0) {
      showError("Could not archive the selected Contract of Service records. Please try again.", { key: "contract-archive" });
    } else {
      showSuccess(
        `${archivedIds.length} ${archivedIds.length === 1 ? "contract" : "contracts"} archived successfully.`,
        { key: "contract-archive" },
      );
    }
  };

  // ── BULK DELETE (Move to Trash Bin) ──
  const handleBulkDelete = async () => {
    const targetIds = Array.from(selectedIds);
    if (!targetIds.length) return;

    setBulkBusy(true);
    const trashedIds = [];

    for (const employeeId of targetIds) {
      try {
        await trashEmployee(employeeId);
        trashedIds.push(employeeId);
      } catch (err) {
        console.error(`Failed to trash contract ${employeeId}:`, err);
      }
    }

    const failedIds = targetIds.filter((id) => !trashedIds.includes(id));

    setContracts((prev) =>
      prev.filter((c) => !trashedIds.includes(c.employee_id))
    );
    clearSelection();
    setBulkBusy(false);

    if (failedIds.length > 0 && trashedIds.length > 0) {
      showWarning(
        `${trashedIds.length} ${trashedIds.length === 1 ? "contract moved" : "contracts moved"} to the Trash Bin; ${failedIds.length} could not be moved.`,
        { key: "contract-delete" },
      );
    } else if (failedIds.length > 0) {
      showError("Could not move the selected Contract of Service records to the Trash Bin. Please try again.", { key: "contract-delete" });
    } else {
      showSuccess(
        `${trashedIds.length} ${trashedIds.length === 1 ? "contract" : "contracts"} moved to the Trash Bin successfully.`,
        { key: "contract-delete" },
      );
    }
  };

  // ── SINGLE DELETE (simple confirm) ──
  const confirmSingleDelete = async () => {
    if (!contractToDelete) return;
    setDeleting(true);

    try {
      await trashEmployee(contractToDelete.employee_id);

      setContracts((previous) =>
        previous.filter(
          (contract) =>
            contract.employee_id !== contractToDelete.employee_id
        )
      );

      setContractToDelete(null);
      showSuccess("Contract of Service record moved to the Trash Bin.", {
        key: "contract-delete",
      });
    } catch {
      showError("Could not move the Contract of Service record to the Trash Bin. Please try again.", { key: "contract-delete" });
    } finally {
      setDeleting(false);
    }
  };

  const handleSingleArchive = (contract) => {
    setContractToArchive(contract);
  };

  const confirmSingleArchive = async () => {
    if (!contractToArchive) return;

    try {
      await archiveEmployee(contractToArchive.employee_id);
      setContracts((previous) =>
        previous.filter(
          (contract) => contract.employee_id !== contractToArchive.employee_id,
        ),
      );
      setContractToArchive(null);
      showSuccess("Contract of Service record moved to the Archive.", { key: "contract-archive" });
    } catch {
      showError("Could not move the Contract of Service record to the Archive. Please try again.", { key: "contract-archive" });
    }
  };

  // =======================================================
  // ADD CONTRACT — the form posts to POST /employees with
  // employmentType "Contract"; the page reloads the list from
  // the server so the new row appears with its real ID.
  // =======================================================

  // The form calls this only AFTER the backend confirmed the create, so the
  // list is re-read from the server here — no page reload and no optimistic
  // row that could duplicate on a retry. Returns whether the refresh worked
  // so the form can report success (or a refresh warning) in the right order.
  const handleAddContract = async () => {
    setShowAddForm(false);

    return loadContracts({ silent: true });
  };

  // =======================================================
  // ADD FORM
  // =======================================================

  const [showAddForm, setShowAddForm] = useState(false);

  // =======================================================
  // ADD FORM HANDLERS
  // =======================================================

  const handleAddEmployee = () => {
    setShowAddForm(true);
  };

  const handleCloseAddForm = () => {
    setShowAddForm(false);
  };

  // =======================================================
  // SEARCH AND FILTERS
  // =======================================================

  const [search, setSearch] = useState(restored.search ?? "");
  const [status, setStatus] = useState(restored.status ?? "");
  const [sex, setSex] = useState(restored.sex ?? "");
  const [civilStatus, setCivilStatus] = useState(restored.civilStatus ?? "");

  // "" = all contracts; otherwise one of EXPIRATION_FILTER (expiring today,
  // within 3 days, expired, not expiring soon). Applied together with every
  // other filter below.
  const [expiration, setExpiration] = useState(restored.expiration ?? "");

  // "Date Added" filter (same as Plantilla page): sort + time buckets based
  // on the contract's engagement date.
  const [dateAdded, setDateAdded] = useState(restored.dateAdded ?? []);
  // Tag filter: shown records must carry ALL selected tags (client-side,
  // like the other COS/JO filters over the loaded rows).
  const [tagFilter, setTagFilter] = useState(restored.tagFilter ?? []);

  // Today's Philippine calendar date, kept current while the page is open so
  // the expiration warnings roll over at midnight without a re-fetch.
  const today = usePhilippineToday();

  const [sortConfig, setSortConfig] = useState(
    restored.sortConfig ?? { key: null, direction: "asc" },
  );

  // Name sorting mirrors the Plantilla Employees page: the structured first
  // or last name is compared, and the direction button supplies A–Z / Z–A.
  const sortOptions = [
    { value: "first_name", label: "First Name" },
    { value: "last_name", label: "Last Name" },
    { value: "sex", label: "Sex" },
    { value: "employment_status_name", label: "Employment Status" },
  ];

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
    setSortConfig((previous) =>
      // Default to surname order, matching the list's backend ordering.
      sortDirectionConfig(previous, "last_name"),
    );
  };

  // =======================================================
  // FILTER CONTRACTS
  // =======================================================

  const tagVersionRef = useRef(listVersion);
  useEffect(() => {
    if (tagVersionRef.current === listVersion) return;
    tagVersionRef.current = listVersion;
    loadContracts({ silent: true });
  }, [listVersion, loadContracts]);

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
    setContracts((previous) =>
      previous.map((contract) => {
        if (!idSet.has(Number(contract.employee_id))) return contract;
        const current = Array.isArray(contract.tags) ? contract.tags : [];
        if (assigned) {
          if (current.some((item) => Number(item.tag_id) === Number(tag.tag_id))) return contract;
          return { ...contract, tags: sortTagsByName([...current, tag]) };
        }
        return {
          ...contract,
          tags: current.filter((item) => Number(item.tag_id) !== Number(tag.tag_id)),
        };
      }),
    );
  }, []);

  const pickerSelectedTagIds = useMemo(() => {
    const idSet = new Set((tagPicker?.ids || []).map(Number));
    if (!idSet.size) return [];
    const rows = contracts.filter((contract) => idSet.has(Number(contract.employee_id)));
    if (!rows.length) return [];
    let common = new Set((rows[0].tags || []).map((tag) => Number(tag.tag_id)));
    for (const row of rows.slice(1)) {
      const rowSet = new Set((row.tags || []).map((tag) => Number(tag.tag_id)));
      common = new Set([...common].filter((id) => rowSet.has(id)));
    }
    return [...common];
  }, [tagPicker, contracts]);

  const openBulkTagPicker = () => {
    const ids = Array.from(selectedIds).map(Number).filter((id) => Number.isSafeInteger(id));
    if (!ids.length) return;
    const rect = document.querySelector(".bulk-bar")?.getBoundingClientRect();
    setTagPicker({
      ids,
      anchorRect: rect || { left: 16, top: 16, bottom: 16, right: 16 },
    });
  };

  // Preserve the page's existing manual memoization while keeping sorting
  // as a separate derived step.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const filteredContracts = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    return contracts.filter((contract) => {
      // The TIN is searched by its digits, so "129-687" finds "129687942000"
      // no matter how the value is stored.
      const matchesSearch =
        !searchValue ||
        [contract.full_name, contract.email, contract.position].some((value) =>
          String(value ?? "").toLowerCase().includes(searchValue),
        ) ||
        matchesTin(contract.tin_id, searchValue);

      const matchesStatus =
        !status ||
        contract.employment_status_name === status;

      const matchesSex =
        !sex ||
        contract.sex === sex;

      const matchesCivilStatus =
        !civilStatus ||
        contract.civil_status === civilStatus;

      // Dates arrive from the DB as YYYY-MM-DD, which compares
      // correctly as strings against the date inputs' values.
      const engagementDate = contract.engagement_date || "";

      // The contract's own end date (Date of Separation) drives this filter;
      // a record without a valid end date never matches an expiring filter.
      const matchesExpiration = matchesExpirationFilter(
        getContractExpiration(contract.separation_date, today),
        expiration,
      );

       const timeBuckets = dateAdded.filter((v) =>
         ["this_week", "last_week", "this_month", "last_month", "this_year", "last_year"].includes(v),
       );
       const matchesDateAdded =
         timeBuckets.length === 0 ||
         timeBuckets.some((bucket) => inTimeBucket(engagementDate, bucket));

      const matchesTags =
        tagFilter.length === 0 ||
        tagFilter.every((id) =>
          (contract.tags || []).some((tag) => String(tag.tag_id) === String(id)),
        );

      return (
        matchesSearch &&
        matchesStatus &&
        matchesSex &&
        matchesCivilStatus &&
        matchesExpiration &&
        matchesTags &&
        matchesDateAdded
      );
    });
  }, [
    contracts,
    search,
    status,
    sex,
    civilStatus,
    expiration,
    today,
    tagFilter,
    dateAdded,
  ]);

  const sortedContracts = useMemo(() => {
    if (dateAdded.includes("newest") || dateAdded.includes("oldest")) {
      return [...filteredContracts].sort((a, b) => {
        const diff = Number(a.employee_id) - Number(b.employee_id);
        return dateAdded.includes("oldest") && !dateAdded.includes("newest")
          ? diff
          : -diff;
      });
    }
    // First/Last Name modes compare the structured name fields; every other
    // option keeps the shared record sort.
    if (sortConfig.key === "first_name" || sortConfig.key === "last_name") {
      return [...filteredContracts].sort((a, b) =>
        compareEmployeeNames(a, b, sortConfig.key, sortConfig.direction),
      );
    }

    return sortRecords(filteredContracts, sortConfig);
  }, [filteredContracts, sortConfig, dateAdded]);

  const PAGE_SIZE = 10;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setLoadingMore(false);
  }, [search, status, sex, expiration, tagFilter, dateAdded, sortConfig]);

  useEffect(() => {
    setVisibleCount((count) =>
      Math.min(Math.max(PAGE_SIZE, count), Math.max(PAGE_SIZE, sortedContracts.length || PAGE_SIZE)),
    );
  }, [sortedContracts.length]);

  const visibleContracts = useMemo(
    () => sortedContracts.slice(0, Math.min(visibleCount, sortedContracts.length)),
    [sortedContracts, visibleCount],
  );

  const loadMoreContracts = useCallback(async () => {
    if (loadingMore || contracts.length >= (dbTotalCount || contracts.length)) return;
    setLoadingMore(true);
    try {
      const currentOffset = contracts.length;
      const data = await getContractEmployees({ offset: currentOffset, limit: PAGE_SIZE });
      
      if (data.total !== undefined) {
        setDbTotalCount(data.total);
      }

      setContracts((prevContracts) => {
        const existingIds = new Set(prevContracts.map((c) => c.employee_id));
        const uniqueNew = data.filter((c) => !existingIds.has(c.employee_id));
        const updatedList = [...prevContracts, ...uniqueNew];
        updatedList.total = data.total ?? prevContracts.total;
        return updatedList;
      });
    } catch (err) {
      console.error("Failed to load more contracts:", err);
      showError("Could not load more contracts. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, contracts.length, dbTotalCount]);

  useEffect(() => {
    if (!loadingMore) return;
    const id = window.requestAnimationFrame(() => setLoadingMore(false));
    return () => window.cancelAnimationFrame(id);
  }, [loadingMore, visibleCount]);

  // =======================================================
  // SEX OPTIONS
  // =======================================================

  const sexOptions = useMemo(() => {
    return [
      ...new Set(
        contracts
          .map((item) => item.sex)
          .filter(Boolean)
      ),
    ];
  }, [contracts]);

  const civilStatusOptions = useMemo(() => {
    return [
      ...new Set(
        contracts
          .map((item) => item.civil_status)
          .filter(Boolean)
      ),
    ];
  }, [contracts]);

  // =======================================================
  // STATUS OPTIONS
  // =======================================================

  const statusOptions = useMemo(() => {
    const values = [
      ...new Set(
        contracts
          .map(
            (item) =>
              item.employment_status_name
          )
          .filter(Boolean)
      ),
    ];

    return values.map((value) => ({
      employment_status_name: value,
    }));
  }, [contracts]);

  // =======================================================
  // STATISTICS
  // =======================================================

  // Counts come from ALL loaded contracts, never the filtered view — the
  // same rule the Plantilla page's chips follow, so a chip's number keeps
  // describing the whole category while other filters are applied.

  const jobOrderCount = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Job Order"
  ).length;

  const contractServiceCount = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Contract of Service"
  ).length;

  // =======================================================
  // PDF EXPORT
  //
  // Two documents, like the Employees page: the compact table of the
  // contracts in view (Data Only), or every field of each contract, one
  // record per page (Full Data). Both preview before they download.
  // =======================================================

  // "core" | "full" — which document the preview shows.
  const [exportPreview, setExportPreview] = useState(null);

  // The document is rebuilt when the records it prints change — not when the
  // page merely re-renders.
  const exportPreviewKey = useMemo(
    () =>
      JSON.stringify(
        exportPreview === "core"
          ? buildRecordListRows(CONTRACT_LIST_COLUMNS, sortedContracts)
          : sortedContracts,
      ),
    [exportPreview, sortedContracts],
  );

  const buildExportPdf = () => {
    if (exportPreview === "full") {
      return exportContractListPDF(sortedContracts, { save: false });
    }

    return exportRecordListPDF(CONTRACT_LIST_COLUMNS, sortedContracts, {
      title: "Contract of Service / Job Order",
      save: false,
    });
  };

  const downloadExportPdf = async () => {
    const isFull = exportPreview === "full";

    const fileName = isFull
      ? contractListFileName("pdf")
      : recordListFileName("contract-of-service", "pdf");

    const blob = isFull
      ? await exportContractListPDF(sortedContracts)
      : await exportRecordListPDF(CONTRACT_LIST_COLUMNS, sortedContracts, {
          title: "Contract of Service / Job Order",
          fileName,
        });
    if (!blob) return null;

    return blob;
  };

  // The XLSX preview is the workbook's own cells; the download writes the
  // very workbook the preview shows.
  const buildExportXlsxPreview = () =>
    exportPreview === "full"
      ? contractFullXlsxPreview(sortedContracts)
      : contractDataXlsxPreview(sortedContracts);

  const downloadExportXlsx = async () => {
    const isFull = exportPreview === "full";
    const result = isFull
      ? await exportContractFullXLSX(sortedContracts)
      : await exportContractDataXLSX(sortedContracts);

    if (!result) return null;

    return result;
  };

  // The export menu: WHAT to export. The formats live in the preview card.
  const exportCategories = [
    {
      id: "core",
      label: "Contract Data Only",
      description: `${sortedContracts.length} contract ${
        sortedContracts.length === 1 ? "record" : "records"
      } in view, as one table`,
      disabled: sortedContracts.length === 0,
      onClick: () => setExportPreview("core"),
    },
    {
      id: "full",
      label: "Full Contract Data",
      description: "Every field of each contract in view, one record per page",
      disabled: sortedContracts.length === 0,
      onClick: () => setExportPreview("full"),
    },
  ];

  // =======================================================
  // PAGE
  // =======================================================

  return (
    <>
      <Helmet>
        <title>
          Contract of Service | DOTr Human Resource Information System
        </title>
      </Helmet>

      <div className="contract-service-page-shell">

        {/* =================================================
            PAGE HEADER
        ================================================= */}

        <div className="contract-service-page-header">

          <div className="contract-service-title-row">

            <h1 className="contract-service-page-title">
              Contract of Service / Job Order
            </h1>

            <span className="contract-service-total-number">
              {dbTotalCount || contracts.total || filteredContracts.length}
            </span>

          </div>

          {/* =================================================
              PAGE ACTIONS — export the records in view, then add
          ================================================= */}

          {/* Export and Add are data-dependent actions: they stay out of the
              page while the initial records are loading, then return with the
              list (and on the error state, where loading is already false). */}
          {!loading && (
          <div className="contract-service-page-actions">

            <ExportMenu
              label="Export"
              categories={exportCategories}
            />

            <button
              type="button"
              className="contract-service-add-button"
              onClick={handleAddEmployee}
            >
              <Plus
                size={17}
                strokeWidth={2.5}
              />

              <span>
                Add Contract Personnel
              </span>
            </button>

          </div>
          )}

        </div>

        {/* =================================================
            STATISTICS
        ================================================= */}

        {/* Employment type pills. They drive the SAME `status` state as the
            toolbar's Employment Status dropdown, exactly like the Plantilla
            Employees page's status chips drive its status dropdown, so the
            two can never hold conflicting values. Clicking the selected pill
            again clears it back to All. */}

        <div className="contract-service-stats-row">

          {/* all */}

          <button
            type="button"
            className={
              "contract-stat-chip contract-stat-all" +
              (status === "" ? " contract-stat-chip-active" : "")
            }
            title={
              status === ""
                ? "Showing every Job Order and Contract of Service record"
                : "Show all Job Order and Contract of Service records"
            }
            aria-pressed={status === ""}
            onClick={() => setStatus("")}
          >

            <span className="contract-stat-label">
              All
            </span>

            <span className="contract-stat-value">
              {dbTotalCount || contracts.total || contracts.length}
            </span>

          </button>

          {/* joborder */}

          <button
            type="button"
            className={
              "contract-stat-chip contract-stat-job-order" +
              (status === "Job Order" ? " contract-stat-chip-active" : "")
            }
            title={
              status === "Job Order"
                ? "Click to remove Job Order filter"
                : "Filter by Job Order"
            }
            aria-pressed={status === "Job Order"}
            onClick={() =>
              setStatus(status === "Job Order" ? "" : "Job Order")
            }
          >

            <span className="contract-stat-label">
              Job Order
            </span>

            <span className="contract-stat-value">
              {jobOrderCount}
            </span>

          </button>

          {/* contractofservie */}

          <button
            type="button"
            className={
              "contract-stat-chip contract-stat-contract-service" +
              (status === "Contract of Service"
                ? " contract-stat-chip-active"
                : "")
            }
            title={
              status === "Contract of Service"
                ? "Click to remove Contract of Service filter"
                : "Filter by Contract of Service"
            }
            aria-pressed={status === "Contract of Service"}
            onClick={() =>
              setStatus(
                status === "Contract of Service" ? "" : "Contract of Service",
              )
            }
          >

            <span className="contract-stat-label">
              Contract of Service
            </span>

            <span className="contract-stat-value">
              {contractServiceCount}
            </span>

          </button>

          <SortDropdown
            options={sortOptions}
            sortConfig={sortConfig}
            onSortKeyChange={handleSortKeyChange}
            onSortDirToggle={handleSortDirToggle}
            directionFormat="alpha"
          />

        </div>

        {/* =================================================
            SCROLLABLE CONTENT (toolbar + table)
        ================================================= */}

        <div className="contract-service-content">

          <ContractofServiceToolbar
          search={search}
          setSearch={setSearch}

          status={status}
          setStatus={setStatus}

          sex={sex}
          setSex={setSex}

          civilStatus={civilStatus}
          setCivilStatus={setCivilStatus}
          civilStatusOptions={civilStatusOptions}

          expiration={expiration}
          setExpiration={setExpiration}

          statusOptions={statusOptions}
          sexOptions={sexOptions}
          tagFilter={tagFilter}
          setTagFilter={setTagFilter}
          tagOptions={allTags}
          dateAdded={dateAdded}
          setDateAdded={setDateAdded}
          />

{/* ==================================
    BULK ACTION BAR — floating bottom sheet
================================== */}

<BulkActionBar
  open={selectedIds.size > 0}
  count={selectedIds.size}
  itemLabel="contract record"
  itemLabelPlural="contract records"
  onClear={clearSelection}
  busy={bulkBusy}
  actions={[
    {
      icon: Tag,
      label: "Tag",
      disabled: !canAssignTags,
      onClick: openBulkTagPicker,
    },
    {
      icon: FileClock,
      label: "Renew Contracts",
      onClick: () => setBulkRenewalOpen(true),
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

        {/* =================================================
            CONTRACT SERVICE TABLE
        ================================================= */}

        {loading ? (
          <PageLoader message="Loading Contract of Service records..." />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Couldn't load contract records"
            detail={error}
          />
        ) : (
          <ContractofServiceTable
            data={sortedContracts}
            sortConfig={sortConfig}
            onSort={handleSort}
            loading={loading}
            loadingMessage="Loading Contract of Service records..."
            emptyMessage={
              search || status || sex || civilStatus || expiration || tagFilter.length || dateAdded.length
                ? "No Contract of Service records match your filters."
                : "No Contract of Service records found."
            }
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            onArchive={handleSingleArchive}
            onDelete={setContractToDelete}
            today={today}
            hasMore={contracts.length < (dbTotalCount || contracts.length)}
            onLoadMore={loadMoreContracts}
            loadingMore={loadingMore}
            listState={{ search, status, sex, civilStatus, expiration, tagFilter, dateAdded, sortConfig }}
            canViewTags={canViewTags}
            canAssignTags={canAssignTags}
            onTagOpen={(employee, rect) =>
              setTagPicker({ ids: [employee.employee_id], anchorRect: rect })
            }
          />
        )}

        </div>

      </div>

      {/* =====================================================
          EXPORT PREVIEW — the PDF is shown before it is downloaded.
          "Data Only" is the compact table; "Full Data" prints every
          field of each contract in view.
      ===================================================== */}

      {exportPreview && (
        <ExportPreviewModal
          title={
            exportPreview === "full"
              ? "Export Full Contract Data"
              : "Export Contract Data Only"
          }
          formats={["pdf", "xlsx"]}
          formatHints={{
            pdf:
              exportPreview === "full"
                ? "Every field, one contract per page"
                : "Compact table of the contracts in view",
            xlsx:
              exportPreview === "full"
                ? "Letterhead, each contract in its sections"
                : "The PDF's table, on the letterhead",
          }}
          previewKey={exportPreviewKey}
          buildPdf={buildExportPdf}
          buildXlsxPreview={buildExportXlsxPreview}
          onDownload={{ pdf: downloadExportPdf, xlsx: downloadExportXlsx }}
          onClose={() => setExportPreview(null)}
        />
      )}

      {/* =====================================================
          SINGLE DELETE CONFIRMATION (simple)
      ===================================================== */}

      <ConfirmDialog
        open={Boolean(contractToDelete)}
        title="Move this record to the Trash Bin?"
        message={
          contractToDelete
            ? `${contractToDelete.full_name || "This record"} will be moved to the Trash Bin. You can restore it later.`
            : ""
        }
        confirmLabel="Move to Trash"
        cancelLabel="Cancel"
        danger
        busy={deleting}
        onConfirm={confirmSingleDelete}
        onCancel={() => setContractToDelete(null)}
      />

      {/* =====================================================
          SINGLE ARCHIVE CONFIRMATION (simple)
      ===================================================== */}

      <ConfirmDialog
        open={Boolean(contractToArchive)}
        title="Archive this record?"
        message={
          contractToArchive
            ? `${contractToArchive.full_name || "This record"} will be moved to the Archive. It will be removed from the active list but preserved for reference.`
            : ""
        }
        confirmLabel="Archive"
        cancelLabel="Cancel"
        danger={false}
        busy={false}
        onConfirm={confirmSingleArchive}
        onCancel={() => setContractToArchive(null)}
      />

      {/* =====================================================
          BULK ARCHIVE CONFIRMATION (type-to-confirm)
      ===================================================== */}

      <ArchiveConfirmDialog
        open={bulkArchiveOpen}
        count={selectedIds.size}
        itemLabel="contract record"
        itemLabelPlural="contract records"
        title="Archive selected records?"
        bodyText={
          selectedIds.size === 1
            ? "The selected contract will be moved to the Archive. It will be removed from the active list but preserved for reference."
            : "The selected contracts will be moved to the Archive. They will be removed from the active list but preserved for reference."
        }
        confirmWord="archive"
        confirmLabel="Archive"
        badgeLabel="ARCHIVE"
        actionType="archive"
        busy={bulkBusy}
        onConfirm={async () => {
          await handleBulkArchive();
          setBulkArchiveOpen(false);
        }}
        onCancel={() => setBulkArchiveOpen(false)}
      />

      {/* =====================================================
          BULK DELETE CONFIRMATION (type-to-confirm, Move to Trash)
      ===================================================== */}

      <ArchiveConfirmDialog
        open={bulkDeleteOpen}
        count={selectedIds.size}
        itemLabel="contract record"
        itemLabelPlural="contract records"
        title="Move selected records to the Trash Bin?"
        bodyText={
          selectedIds.size === 1
            ? "The selected contract will be moved to the Trash Bin. You can restore it later, or delete it permanently from there."
            : "The selected contracts will be moved to the Trash Bin. You can restore them later, or delete them permanently from there."
        }
        confirmWord="trash"
        confirmLabel="Move to Trash"
        badgeLabel="TRASH"
        actionType="delete"
        busy={bulkBusy}
        onConfirm={async () => {
          await handleBulkDelete();
          setBulkDeleteOpen(false);
        }}
        onCancel={() => setBulkDeleteOpen(false)}
      />

      {/* =====================================================
          BULK CONTRACT RENEWAL — review + validate each selected
          contract, then renew them one at a time through the
          existing single-renewal endpoint.
      ===================================================== */}

      {bulkRenewalOpen && (
        <BulkContractRenewalModal
          contracts={contracts.filter((contract) =>
            selectedIds.has(contract.employee_id),
          )}
          onClose={() => setBulkRenewalOpen(false)}
          onProcessed={handleBulkRenewalProcessed}
        />
      )}

      {/* =====================================================
          ADD CONTRACT FORM
      ===================================================== */}

      {showAddForm && (
        <ContractServiceAddForm
          onClose={handleCloseAddForm}
          onSubmit={handleAddContract}
        />
      )}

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

    </>
  );
}
