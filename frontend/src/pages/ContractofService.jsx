import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Plus, Trash2 } from "lucide-react";

import ContractofServiceToolbar from "../components/ContractofServiceToolbar";
import ContractofServiceTable from "../components/ContractofServiceTable";
import ContractServiceAddForm from "../components/ContractServiceAddForm";
import ConfirmDialog from "../components/ConfirmDialog";
import SuccessModal from "../components/SuccessModal";
import LoadStateMessage from "../components/LoadStateMessage";
import SortDropdown from "../components/SortDropdown";

import { getContractEmployees } from "../api/contractApi";
import { deleteEmployee } from "../api/employeeApi";
import {
  nextSortConfig,
  sortDirectionConfig,
  sortRecords,
} from "../utils/tableSort";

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

  // ── DELETE CONFIRMATION ──
  const [recordToDelete, setRecordToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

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

  // =======================================================
  // ADD FORM
  // =======================================================

  const [showAddForm, setShowAddForm] = useState(false);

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

  const filteredContracts = useMemo(() => {
    const searchValue = search.toLowerCase().trim();

    return contracts.filter((contract) => {
      const matchesSearch =
        !searchValue ||
        contract.full_name
          ?.toLowerCase()
          .includes(searchValue) ||
        contract.tin_id
          ?.toLowerCase()
          .includes(searchValue) ||
        contract.email
          ?.toLowerCase()
          .includes(searchValue);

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
  // DELETE — moves the contract to the Trash Bin via the
  // shared state endpoint (the row keeps all its data and
  // can be restored from the Trash Bin page).
  // =======================================================

  const confirmDelete = async () => {
    if (!recordToDelete) return;
    setDeleting(true);

    try {
      await deleteEmployee(recordToDelete.employee_id);

      setContracts((previous) =>
        previous.filter(
          (contract) =>
            contract.employee_id !== recordToDelete.employee_id
        )
      );

      setRecordToDelete(null);
      setResult({
        title: "Record Moved to Trash Bin",
        message: `${recordToDelete.full_name || "The record"} has been moved to the Trash Bin.`,
      });
    } catch (err) {
      alert(`Failed to delete: ${err.message}`);
    } finally {
      setDeleting(false);
    }
  };

  // =======================================================
  // ADD EMPLOYEE BUTTON
  // =======================================================

  const handleAddEmployee = () => {
    setShowAddForm(true);
  };

  // =======================================================
  // CLOSE ADD FORM
  // =======================================================

  const handleCloseAddForm = () => {
    setShowAddForm(false);
  };

  // =======================================================
  // ADD NEW CONTRACT — the form posts to POST /employees with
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
      title: "Contract Added",
      message: "The new contract has been added to the active list.",
    });
  };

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
              Contract of Service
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
            onDelete={(contract) => setRecordToDelete(contract)}
          />
        )}

        </div>

      </div>

      {/* =====================================================
          DELETE CONFIRMATION
      ===================================================== */}

      <ConfirmDialog
        open={Boolean(recordToDelete)}
        title="Move this record to the Trash Bin?"
        message={
          recordToDelete
            ? `${recordToDelete.full_name || "This record"} will be moved to the Trash Bin. You can restore it later.`
            : ""
        }
        confirmLabel="Move to Trash"
        cancelLabel="Cancel"
        icon={Trash2}
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setRecordToDelete(null)}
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
