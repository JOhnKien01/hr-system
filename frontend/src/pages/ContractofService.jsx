import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Plus } from "lucide-react";

import ContractofServiceToolbar from "../components/ContractofServiceToolbar";
import ContractofServiceTable from "../components/ContractofServiceTable";
import ContractServiceAddForm from "../components/ContractServiceAddForm";

import "../styles/pages/ContractofService.css";

// =========================================================
// TEMPORARY CONTRACT DATA
// =========================================================

const initialContracts = [
  {
    employee_id: 1,

    full_name: "Juan Santos Dela Cruz",
    first_name: "Juan",
    middle_name: "Santos",
    last_name: "Dela Cruz",

    sex: "Male",
    civil_status: "Single",
    date_of_birth: "January 15, 1998",
    place_of_birth: "Baguio City",

    tin_id: "123-456-789",

    email: "juan.delacruz@dotr.gov.ph",
    contact_number: "09123456789",

    employment_status_name: "Job Order",

    engagement_date: "January 1, 2026",
    separation_date: "December 31, 2026",
  },

  {
    employee_id: 2,

    full_name: "Maria Cruz Santos",
    first_name: "Maria",
    middle_name: "Cruz",
    last_name: "Santos",

    sex: "Female",
    civil_status: "Married",
    date_of_birth: "March 20, 1997",
    place_of_birth: "Quezon City",

    tin_id: "987-654-321",

    email: "maria.santos@dotr.gov.ph",
    contact_number: "09987654321",

    employment_status_name: "Contract of Service",

    engagement_date: "January 15, 2026",
    separation_date: "December 31, 2026",
  },

  {
    employee_id: 3,

    full_name: "Carlos Lopez Reyes",
    first_name: "Carlos",
    middle_name: "Lopez",
    last_name: "Reyes",

    sex: "Male",
    civil_status: "Single",
    date_of_birth: "July 8, 1995",
    place_of_birth: "Cebu City",

    tin_id: "456-789-012",

    email: "carlos.reyes@dotr.gov.ph",
    contact_number: "09187654321",

    employment_status_name: "Job Order",

    engagement_date: "March 1, 2026",
    separation_date: "August 31, 2026",
  },

  {
    employee_id: 4,

    full_name: "Ana Garcia Villanueva",
    first_name: "Ana",
    middle_name: "Garcia",
    last_name: "Villanueva",

    sex: "Female",
    civil_status: "Single",
    date_of_birth: "November 12, 1999",
    place_of_birth: "Davao City",

    tin_id: "321-654-987",

    email: "ana.villanueva@dotr.gov.ph",
    contact_number: "09234567891",

    employment_status_name: "Contract of Service",

    engagement_date: "February 15, 2026",
    separation_date: "February 14, 2027",
  },

  {
    employee_id: 5,

    full_name: "Miguel Ramos Torres",
    first_name: "Miguel",
    middle_name: "Ramos",
    last_name: "Torres",

    sex: "Male",
    civil_status: "Married",
    date_of_birth: "April 3, 1990",
    place_of_birth: "Makati City",

    tin_id: "654-321-098",

    email: "miguel.torres@dotr.gov.ph",
    contact_number: "09345678912",

    employment_status_name: "Job Order",

    engagement_date: "January 1, 2026",
    separation_date: "June 30, 2026",
  },

  {
    employee_id: 6,

    full_name: "Isabelle Flores Mendoza",
    first_name: "Isabelle",
    middle_name: "Flores",
    last_name: "Mendoza",

    sex: "Female",
    civil_status: "Single",
    date_of_birth: "September 22, 1996",
    place_of_birth: "Pasig City",

    tin_id: "147-258-369",

    email: "isabelle.mendoza@dotr.gov.ph",
    contact_number: "09456789123",

    employment_status_name: "Contract of Service",

    engagement_date: "April 1, 2026",
    separation_date: "March 31, 2027",
  },

  {
    employee_id: 7,

    full_name: "Rafael Gonzales Bautista",
    first_name: "Rafael",
    middle_name: "Gonzales",
    last_name: "Bautista",

    sex: "Male",
    civil_status: "Married",
    date_of_birth: "June 17, 1988",
    place_of_birth: "Manila",

    tin_id: "258-369-147",

    email: "rafael.bautista@dotr.gov.ph",
    contact_number: "09567891234",

    employment_status_name: "Job Order",

    engagement_date: "January 1, 2026",
    separation_date: "December 31, 2026",
  },

  {
    employee_id: 8,

    full_name: "Sofia Cruz Navarro",
    first_name: "Sofia",
    middle_name: "Cruz",
    last_name: "Navarro",

    sex: "Female",
    civil_status: "Widowed",
    date_of_birth: "December 5, 1993",
    place_of_birth: "Quezon City",

    tin_id: "369-147-258",

    email: "sofia.navarro@dotr.gov.ph",
    contact_number: "09678912345",

    employment_status_name: "Contract of Service",

    engagement_date: "May 1, 2026",
    separation_date: "October 31, 2026",
  },

  {
    employee_id: 9,

    full_name: "Daniel Santiago Aquino",
    first_name: "Daniel",
    middle_name: "Santiago",
    last_name: "Aquino",

    sex: "Male",
    civil_status: "Single",
    date_of_birth: "August 30, 2001",
    place_of_birth: "Taguig City",

    tin_id: "741-852-963",

    email: "daniel.aquino@dotr.gov.ph",
    contact_number: "09789123456",

    employment_status_name: "Job Order",

    engagement_date: "June 1, 2026",
    separation_date: "November 30, 2026",
  },
];

// =========================================================
// CONTRACT OF SERVICE PAGE
// =========================================================

export default function ContractOfService() {
  const [contracts, setContracts] = useState(initialContracts);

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