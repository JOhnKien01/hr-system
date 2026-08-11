import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Plus } from "lucide-react";

import ContractofServiceToolbar from "../components/ContractofServiceToolbar";
import ContractofServiceTable from "../components/ContractofServiceTable";

import "../styles/pages/ContractOfService.css";


// =========================================================
// TEMPORARY CONTRACT DATA
// =========================================================

const initialContracts = [
  {
    employee_id: 1,

    full_name: "Juan Dela Cruz",
    first_name: "Juan",
    middle_name: "Santos",
    last_name: "Dela Cruz",

    sex: "Male",
    civil_status: "Single",
    date_of_birth: "January 15, 1998",
    place_of_birth: "Baguio City",

    tin_id: "123-456-789",
    gsis_id: "1234567890",
    philhealth_id: "12-345678901-2",
    pagibig_id: "1234-5678-9012",

    email: "juan.delacruz@dotr.gov.ph",
    contact_number: "09123456789",

    employment_status_name: "Active",

    contract_no: "COS-2026-001",
    contract_start: "January 1, 2026",
    contract_end: "December 31, 2026",
  },

  {
    employee_id: 2,

    full_name: "Maria Santos",
    first_name: "Maria",
    middle_name: "Cruz",
    last_name: "Santos",

    sex: "Female",
    civil_status: "Married",
    date_of_birth: "March 20, 1997",
    place_of_birth: "Quezon City",

    tin_id: "987-654-321",
    gsis_id: "9876543210",
    philhealth_id: "98-765432109-8",
    pagibig_id: "9876-5432-1098",

    email: "maria.santos@dotr.gov.ph",
    contact_number: "09987654321",

    employment_status_name: "Active",

    contract_no: "COS-2026-002",
    contract_start: "January 15, 2026",
    contract_end: "December 31, 2026",
  },
];


// =========================================================
// CONTRACT OF SERVICE PAGE
// =========================================================

export default function ContractOfService() {
  const [contracts, setContracts] = useState(initialContracts);

  // =======================================================
  // SEARCH AND FILTERS
  // =======================================================

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sex, setSex] = useState("");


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


      return (
        matchesSearch &&
        matchesStatus &&
        matchesSex
      );
    });

  }, [
    contracts,
    search,
    status,
    sex,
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
    setContracts((previous) =>
      previous.filter(
        (contract) =>
          contract.employee_id !== contractId
      )
    );
  };


  // =======================================================
  // ADD EMPLOYEE
  // =======================================================

  const handleAddEmployee = () => {
    // Connect this to your Add Employee / Add Contract modal
    // or navigate to your add employee page later.

    console.log("Add Employee clicked");
  };


  // =======================================================
  // STATISTICS
  // =======================================================

  const activeContracts = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Active"
  ).length;


  const expiredContracts = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Expired"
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


      <div className="contract-service-page">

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


          {/* ADD EMPLOYEE BUTTON */}

          <button
            type="button"
            className="contract-service-add-button"
            onClick={handleAddEmployee}
          >
            <Plus size={17} strokeWidth={2.5} />
            <span>Add Employee</span>
          </button>

        </div>


        {/* =================================================
            STATISTICS
        ================================================= */}

        <div className="contract-service-stats-row">

          {/* TOTAL */}

          <div className="contract-stat-chip">

            <span className="contract-stat-label">
              Total
            </span>

            <span className="contract-stat-value">
              {contracts.length}
            </span>

          </div>


          {/* ACTIVE */}

          <div className="contract-stat-chip contract-stat-active">

            <span className="contract-stat-label">
              Active
            </span>

            <span className="contract-stat-value">
              {activeContracts}
            </span>

          </div>


          {/* EXPIRED */}

          <div className="contract-stat-chip contract-stat-expired">

            <span className="contract-stat-label">
              Expired
            </span>

            <span className="contract-stat-value">
              {expiredContracts}
            </span>

          </div>

        </div>


        {/* =================================================
            CONTRACT SERVICE TOOLBAR
        ================================================= */}

        <ContractofServiceToolbar
          search={search}
          setSearch={setSearch}

          status={status}
          setStatus={setStatus}

          sex={sex}
          setSex={setSex}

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
    </>
  );
}