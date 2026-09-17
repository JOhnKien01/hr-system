import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Plus } from "lucide-react";

import ContractofServiceToolbar from "../components/ContractofServiceToolbar";
import ContractofServiceTable from "../components/ContractofServiceTable";
import ContractServiceAddForm from "../components/ContractServiceAddForm";

import {
  ARCHIVE_TYPES,
  addArchivedRecord,
  getRestoredRecords,
  removeRestoredRecord,
} from "../utils/archiveStore";

// =========================================================
// CONTRACT DELETIONS
//
// The contract list is frontend-only demo data, so deletions
// and restores must be remembered here or every reload would
// resurrect deleted records (and forget restored ones).
// =========================================================

const CONTRACT_DELETIONS_KEY = "hr-system:contract-deletions";

function getDeletedContractIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONTRACT_DELETIONS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function rememberDeletedContract(employeeId) {
  try {
    const ids = getDeletedContractIds();
    if (!ids.includes(String(employeeId))) {
      ids.push(String(employeeId));
      localStorage.setItem(CONTRACT_DELETIONS_KEY, JSON.stringify(ids));
    }
  } catch {
    // Storage unavailable — deletion just won't persist across reloads.
  }
}

function forgetDeletedContract(employeeId) {
  try {
    const ids = getDeletedContractIds().filter(
      (id) => id !== String(employeeId),
    );
    localStorage.setItem(CONTRACT_DELETIONS_KEY, JSON.stringify(ids));
  } catch {
    // Storage unavailable.
  }
}

import "../styles/pages/ContractofService.css";

// =========================================================
// TEMPORARY CONTRACT DATA
// =========================================================

const initialContracts = [
  {
    employee_id: 2,

    full_name: "Patricia Morales Vergara",
    first_name: "Patricia",
    middle_name: "Morales",
    last_name: "Vergara",

    sex: "Female",
    civil_status: "Divorced",
    date_of_birth: "February 14, 1994",
    place_of_birth: "Iloilo City",

    tin_id: "852-963-741",

    email: "patricia.vergara@dotr.gov.ph",
    contact_number: "09891234567",

    employment_status_name: "Job Order",

    engagement_date: "July 1, 2026",
    separation_date: "December 31, 2026",
  },

  {
    employee_id: 3,

    full_name: "Joshua Del Rosario Fernandez",
    first_name: "Joshua",
    middle_name: "Del Rosario",
    last_name: "Fernandez",

    sex: "Male",
    civil_status: "Single",
    date_of_birth: "May 27, 2000",
    place_of_birth: "Zamboanga City",

    tin_id: "159-357-486",

    email: "joshua.fernandez@dotr.gov.ph",
    contact_number: "09912345678",

    employment_status_name: "Contract of Service",

    engagement_date: "March 15, 2026",
    separation_date: "March 14, 2027",
  },

  {
    employee_id: 4,

    full_name: "Christine Bautista Ocampo",
    first_name: "Christine",
    middle_name: "Bautista",
    last_name: "Ocampo",

    sex: "Female",
    civil_status: "Married",
    date_of_birth: "October 9, 1992",
    place_of_birth: "Bacolod City",

    tin_id: "753-951-486",

    email: "christine.ocampo@dotr.gov.ph",
    contact_number: "09923456781",

    employment_status_name: "Job Order",

    engagement_date: "February 1, 2026",
    separation_date: "July 31, 2026",
  },

  {
    employee_id: 5,

    full_name: "Ricardo Domingo Salazar",
    first_name: "Ricardo",
    middle_name: "Domingo",
    last_name: "Salazar",

    sex: "Male",
    civil_status: "Widowed",
    date_of_birth: "January 3, 1985",
    place_of_birth: "Cagayan de Oro City",

    tin_id: "486-159-753",

    email: "ricardo.salazar@dotr.gov.ph",
    contact_number: "09934567812",

    employment_status_name: "Contract of Service",

    engagement_date: "January 1, 2026",
    separation_date: "December 31, 2026",
  },

  {
    employee_id: 6,

    full_name: "Angelica Reyes Castillo",
    first_name: "Angelica",
    middle_name: "Reyes",
    last_name: "Castillo",

    sex: "Female",
    civil_status: "Single",
    date_of_birth: "June 18, 1999",
    place_of_birth: "Tacloban City",

    tin_id: "357-486-159",

    email: "angelica.castillo@dotr.gov.ph",
    contact_number: "09945678123",

    employment_status_name: "Job Order",

    engagement_date: "August 1, 2026",
    separation_date: "January 31, 2027",
  }
];

// =========================================================
// CONTRACT OF SERVICE PAGE
// =========================================================

export default function ContractOfService() {
  const [contracts, setContracts] = useState(() => {
    // Drop demo records the user deleted, and bring back any
    // contracts restored from the Archive page.
    const deletedIds = getDeletedContractIds();
    const restored = getRestoredRecords(ARCHIVE_TYPES.CONTRACT);

    const kept = initialContracts.filter(
      (contract) =>
        !deletedIds.includes(String(contract.employee_id)) &&
        !restored.some(
          (restoredContract) =>
            String(restoredContract.employee_id) ===
            String(contract.employee_id),
        ),
    );

    return [...kept, ...restored];
  });

  // Any demo contract that was restored from the Archive is no
  // longer "deleted" — clear its marker so a later archive of the
  // same record starts from a clean state.
  getRestoredRecords(ARCHIVE_TYPES.CONTRACT).forEach((contract) =>
    forgetDeletedContract(contract.employee_id),
  );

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
        contract.contract_no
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

      // engagement_date is stored as a readable string
      // (e.g. "January 1, 2026"), so convert before comparing
      const engagementDate = contract.engagement_date
        ? new Date(contract.engagement_date)
        : null;

      const matchesDateFrom =
        !dateHiredFrom ||
        (engagementDate &&
          engagementDate >= new Date(dateHiredFrom));

      const matchesDateTo =
        !dateHiredTo ||
        (engagementDate &&
          engagementDate <= new Date(dateHiredTo));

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
  // DELETE
  // =======================================================

  const handleDelete = (contractId) => {
    // Snapshot the contract for the Archive page before it
    // leaves the active list (restore flow reads this snapshot).
    const contractToArchive = contracts.find(
      (contract) => contract.employee_id === contractId,
    );

    if (contractToArchive) {
      // If this record was previously restored, drop its restored
      // snapshot so it doesn't sit in two lists at once.
      removeRestoredRecord(ARCHIVE_TYPES.CONTRACT, contractId);

      addArchivedRecord(ARCHIVE_TYPES.CONTRACT, contractToArchive);
    }

    // Remember the deletion so a page reload doesn't resurrect
    // the demo record while it sits in the Archive.
    rememberDeletedContract(contractId);

    setContracts((previous) =>
      previous.filter(
        (contract) =>
          contract.employee_id !== contractId
      )
    );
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
  // ADD NEW CONTRACT
  // =======================================================

  const handleAddContract = (newContract) => {
    const newEmployee = {
      ...newContract,

      // Generate a simple temporary ID
      // until the backend provides the real ID.
      employee_id:
        Date.now(),
    };

    setContracts((previous) => [
      ...previous,
      newEmployee,
    ]);

    // Close the form after saving
    setShowAddForm(false);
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

        <ContractofServiceTable
          data={filteredContracts}
          loading={false}
          emptyMessage="No Contract of Service records found."
          onDelete={handleDelete}
        />

        </div>

      </div>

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