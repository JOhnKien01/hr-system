import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Plus, Trash2, Archive } from "lucide-react";

import ContractofServiceToolbar from "../components/ContractofServiceToolbar";
import ContractofServiceTable from "../components/ContractofServiceTable";
import ContractServiceAddForm from "../components/ContractServiceAddForm";
import ArchiveConfirmDialog from "../components/ArchiveConfirmDialog";
import BulkActionBar from "../components/BulkActionBar";
import SuccessModal from "../components/SuccessModal";
import LoadStateMessage from "../components/LoadStateMessage";
import SortDropdown from "../components/SortDropdown";

import { getContractEmployees } from "../api/contractApi";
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

export default function ContractOfService() {
  // ── DATA ──
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ── MULTI-SELECT (bulk archive / delete) ──
  // selectedIds holds every checked contract.
  // The bulk bar only appears once at least one row is checked.
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  // Single-row delete (hover trash icon) opens the type-to-confirm dialog.
  const [contractToDelete, setContractToDelete] = useState(null);
  const [contractToArchive, setContractToArchive] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk action dialogs
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Result toast (bulk or single)
  const [result, setResult] = useState(null);

  // Load contract employees from the database.
  const loadContracts = useCallback(async () => {
    setLoading(true);

    try {
      const data = await getContractEmployees();
      setContracts(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadContracts();
  }, [loadContracts]);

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

  // ── BULK ARCHIVE ──
  const handleBulkArchive = async () => {
    const targetIds = Array.from(selectedIds);
    if (!targetIds.length) return;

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

    setResult({
      action: "archive",
      archived: archivedIds.length,
      failed: failedIds.length,
    });
  };

  // ── BULK DELETE (Move to Trash Bin) ──
  const handleBulkDelete = async () => {
    const targetIds = Array.from(selectedIds);
    if (!targetIds.length) return;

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

    setResult({
      action: "delete",
      archived: trashedIds.length,
      failed: failedIds.length,
    });
  };

  // ── SINGLE DELETE (type-to-confirm) ──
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
      setResult({
        action: "delete",
        archived: 1,
        failed: 0,
      });
    } catch (err) {
      alert(`Failed to delete: ${err.message}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleSingleArchive = (contract) => {
    setContractToArchive(contract);
    setArchiveConfirmOpen(true);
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
      setArchiveConfirmOpen(false);
      setResult({ action: "archive", archived: 1, failed: 0 });
    } catch (err) {
      alert(`Failed to archive: ${err.message}`);
    }
  };

  // =======================================================
  // ADD CONTRACT — the form posts to POST /employees with
  // employmentType "Contract"; the page reloads the list from
  // the server so the new row appears with its real ID.
  // =======================================================

  const handleAddContract = async () => {
    setShowAddForm(false);

    try {
      setLoading(true);
      const fresh = await getContractEmployees();
      setContracts(fresh);
      setError(null);
    } catch {
      // Keep the current list on reload failure.
    }

    setResult({
      action: "add",
      archived: 1,
      failed: 0,
      title: "Contract Added",
      message: "The new contract has been added to the active list.",
    });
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

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sex, setSex] = useState("");
  const [dateHiredFrom, setDateHiredFrom] = useState("");
  const [dateHiredTo, setDateHiredTo] = useState("");

  const [sortConfig, setSortConfig] = useState({
    key: null,
    direction: "asc",
  });

  const sortOptions = [
    { value: "full_name", label: "Full Name" },
    { value: "sex", label: "Sex" },
    { value: "civil_status", label: "Civil Status" },
    { value: "engagement_date", label: "Date Hired" },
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
      sortDirectionConfig(previous, "full_name"),
    );
  };

  // =======================================================
  // FILTER CONTRACTS
  // =======================================================

  // Preserve the page's existing manual memoization while keeping sorting
  // as a separate derived step.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const filteredContracts = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    return contracts.filter((contract) => {
      const matchesSearch =
        !searchValue ||
        [contract.full_name, contract.tin_id, contract.email].some((value) =>
          String(value ?? "").toLowerCase().includes(searchValue),
        );

      const matchesStatus =
        !status ||
        contract.employment_status_name === status;

      const matchesSex =
        !sex ||
        contract.sex === sex;

      // Dates arrive from the DB as YYYY-MM-DD, which compares
      // correctly as strings against the date inputs' values.
      const engagementDate = contract.engagement_date || "";

      const matchesDateFrom =
        !dateHiredFrom ||
        (engagementDate &&
          engagementDate >= dateHiredFrom);

      const matchesDateTo =
        !dateHiredTo ||
        (engagementDate &&
          engagementDate <= dateHiredTo);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesSex &&
        matchesDateFrom &&
        matchesDateTo
      );
    });
  }, [
    contracts,
    search,
    status,
    sex,
    dateHiredFrom,
    dateHiredTo,
  ]);

  const sortedContracts = useMemo(
    () => sortRecords(filteredContracts, sortConfig),
    [filteredContracts, sortConfig],
  );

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

  const activeContracts = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Job Order"
  ).length;

  const expiredContracts = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Contract of Service"
  ).length;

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
              {filteredContracts.length}
            </span>

          </div>

          {/* =================================================
              ADD EMPLOYEE BUTTON
          ================================================= */}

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
              Add Contract of Service / Job Order
            </span>
          </button>

        </div>

        {/* =================================================
            STATISTICS
        ================================================= */}

        <div className="contract-service-stats-row">

          {/* joborder */}

          <div className="contract-stat-chip contract-stat-active">

            <span className="contract-stat-label">
              Job Order
            </span>

            <span className="contract-stat-value">
              {activeContracts}
            </span>

          </div>

          {/* contractofservie */}

          <div className="contract-stat-chip contract-stat-expired">

            <span className="contract-stat-label">
              Contract of Service
            </span>

            <span className="contract-stat-value">
              {expiredContracts}
            </span>

          </div>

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

          dateHiredFrom={dateHiredFrom}
          setDateHiredFrom={setDateHiredFrom}

          dateHiredTo={dateHiredTo}
          setDateHiredTo={setDateHiredTo}

          statusOptions={statusOptions}
          sexOptions={sexOptions}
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
  busy={false}
  actions={[
    {
      icon: Archive,
      label: "Archive",
      className: "bulk-bar-archive-btn",
      onClick: handleBulkArchive,
    },
    {
      icon: Trash2,
      label: "Move to Trash",
      className: "bulk-bar-destructive",
      onClick: handleBulkDelete,
    },
  ]}
/>

        {/* =================================================
            CONTRACT SERVICE TABLE
        ================================================= */}

        {error ? (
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
              search || status || sex || dateHiredFrom || dateHiredTo
                ? "No Contract of Service records match your filters."
                : "No Contract of Service records found."
            }
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            onArchive={handleSingleArchive}
            onDelete={setContractToDelete}
          />
        )}

        </div>

      </div>

      {/* =====================================================
          SINGLE DELETE CONFIRMATION (type-to-confirm)
      ===================================================== */}

      <ArchiveConfirmDialog
        open={Boolean(contractToDelete)}
        count={1}
        itemLabel="contract record"
        itemLabelPlural="contract records"
        title="Move this record to the Trash Bin?"
        bodyText={
          contractToDelete
            ? `${contractToDelete.full_name || "This record"} will be moved to the Trash Bin. You can restore it later.`
            : ""
        }
        confirmWord="trash"
        confirmLabel="Move to Trash"
        badgeLabel="TRASH"
        icon={Trash2}
        actionType="delete"
        busy={deleting}
        onConfirm={confirmSingleDelete}
        onCancel={() => setContractToDelete(null)}
      />

      {/* =====================================================
          BULK ARCHIVE CONFIRMATION
      ===================================================== */}

      <ArchiveConfirmDialog
        open={archiveConfirmOpen}
        count={contractToArchive ? 1 : selectedIds.size}
        itemLabel="contract record"
        itemLabelPlural="contract records"
        title={contractToArchive ? "Archive this record?" : "Archive selected records?"}
        bodyText={
          contractToArchive
            ? `${contractToArchive.full_name || "This record"} will be moved to the Archive. It will be removed from the active list but preserved for reference.`
            : selectedIds.size === 1
            ? "The selected contract will be moved to the Archive. It will be removed from the active list but preserved for reference."
            : "The selected contracts will be moved to the Archive. They will be removed from the active list but preserved for reference."
        }
        confirmWord="archive"
        confirmLabel="Archive"
        badgeLabel="ARCHIVE"
        icon={Archive}
        actionType="archive"
        busy={false}
        onConfirm={contractToArchive ? confirmSingleArchive : handleBulkArchive}
        onCancel={() => {
          setContractToArchive(null);
          setArchiveConfirmOpen(false);
        }}
      />

      {/* =====================================================
          BULK DELETE CONFIRMATION (Move to Trash)
      ===================================================== */}

      <ArchiveConfirmDialog
        open={deleteConfirmOpen}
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
        icon={Trash2}
        actionType="delete"
        busy={false}
        onConfirm={handleBulkDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />

      {/* =====================================================
          RESULT TOAST
      ===================================================== */}

      <SuccessModal
        open={Boolean(result)}
        title={result?.action === "archive" ? "Moved to Archive" : "Moved to Trash Bin"}
        message={
          result
            ? result.failed > 0
              ? `${result.archived} ${result.action === "archive" ? "archived" : "moved"}, ${result.failed} could not be processed.`
              : result.action === "archive"
                ? `${result.archived} ${result.archived === 1 ? "record has" : "records have"} been archived.`
                : `${result.archived} ${result.archived === 1 ? "record has" : "records have"} been moved to the Trash Bin. Restore or permanently delete them there.`
            : ""
        }
        autoCloseMs={2500}
        onClose={() => setResult(null)}
      />

      {/* =====================================================
          ADD CONTRACT FORM
      ===================================================== */}

      {showAddForm && (
        <ContractServiceAddForm
          onClose={handleCloseAddForm}
          onSubmit={handleAddContract}
        />
      )}

    </>
  );
}
