import { useEffect, useMemo, useState } from "react";
import EmployeeTable from "../components/EmployeeTable";
import EmployeeToolbar from "../components/EmployeeToolbar";
import "../styles/pages/ContractOfService.css";

export default function ContractOfService() {
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [placeOfAssignment, setPlaceOfAssignment] = useState("");
  const [operatingUnit, setOperatingUnit] = useState("");
  const [sex, setSex] = useState("");

  /*
   * Temporary data structure.
   *
   * Replace this with your API call once your
   * Contract of Service backend is ready.
   */
  useEffect(() => {
    setLoading(false);

    setContracts([
      {
        employee_id: 1,
        full_name: "Juan Dela Cruz",
        plantilla_item_no: "COS-001",
        contract_no: "COS-2026-001",
        position_title: "Administrative Assistant",
        operating_unit_name: "Central Office",
        place_name: "Manila",
        contract_start: "January 1, 2026",
        contract_end: "December 31, 2026",
        employment_status_name: "Active",
      },
      {
        employee_id: 2,
        full_name: "Maria Santos",
        plantilla_item_no: "COS-002",
        contract_no: "COS-2026-002",
        position_title: "Administrative Aide",
        operating_unit_name: "Central Office",
        place_name: "Quezon City",
        contract_start: "January 15, 2026",
        contract_end: "December 31, 2026",
        employment_status_name: "Active",
      },
    ]);
  }, []);

  /*
   * TABLE COLUMNS
   */
  const columns = [
    {
      key: "contract_no",
      label: "Contract No.",
    },
    {
      key: "full_name",
      label: "Name",
    },
    {
      key: "position_title",
      label: "Position",
    },
    {
      key: "operating_unit_name",
      label: "Operating Unit",
    },
    {
      key: "place_name",
      label: "Place of Assignment",
    },
    {
      key: "contract_start",
      label: "Start Date",
    },
    {
      key: "contract_end",
      label: "End Date",
    },
    {
      key: "employment_status_name",
      label: "Status",
    },
  ];

  /*
   * FILTER CONTRACTS
   */
  const filteredContracts = useMemo(() => {
    return contracts.filter((contract) => {
      const searchValue = search.toLowerCase().trim();

      const matchesSearch =
        !searchValue ||
        contract.full_name
          ?.toLowerCase()
          .includes(searchValue) ||
        contract.contract_no
          ?.toLowerCase()
          .includes(searchValue) ||
        contract.plantilla_item_no
          ?.toLowerCase()
          .includes(searchValue);

      const matchesOperatingUnit =
        !operatingUnit ||
        contract.operating_unit_name === operatingUnit;

      const matchesPlace =
        !placeOfAssignment ||
        contract.place_name === placeOfAssignment;

      const matchesSex =
        !sex ||
        contract.sex === sex;

      const matchesStatus =
        !status ||
        contract.employment_status_name === status;

      return (
        matchesSearch &&
        matchesOperatingUnit &&
        matchesPlace &&
        matchesSex &&
        matchesStatus
      );
    });
  }, [
    contracts,
    search,
    operatingUnit,
    placeOfAssignment,
    sex,
    status,
  ]);

  /*
   * FILTER OPTIONS
   */
  const operatingUnitOptions = useMemo(() => {
    const values = [
      ...new Set(
        contracts
          .map((item) => item.operating_unit_name)
          .filter(Boolean)
      ),
    ];

    return values.map((value) => ({
      operating_unit_name: value,
    }));
  }, [contracts]);

  const placeOfAssignmentOptions = useMemo(() => {
    const values = [
      ...new Set(
        contracts
          .map((item) => item.place_name)
          .filter(Boolean)
      ),
    ];

    return values.map((value) => ({
      place_name: value,
    }));
  }, [contracts]);

  const statusOptions = useMemo(() => {
    const values = [
      ...new Set(
        contracts
          .map((item) => item.employment_status_name)
          .filter(Boolean)
      ),
    ];

    return values.map((value) => ({
      employment_status_name: value,
    }));
  }, [contracts]);

  /*
   * DELETE
   *
   * Connect this to your API later.
   */
  const handleDelete = (contractId) => {
    setContracts((previous) =>
      previous.filter(
        (contract) =>
          contract.employee_id !== contractId
      )
    );
  };

  /*
   * STATS
   */
  const activeContracts = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Active"
  ).length;

  const expiredContracts = contracts.filter(
    (contract) =>
      contract.employment_status_name === "Expired"
  ).length;

  return (
    <div className="contract-service-page">

      {/* ==========================================
          PAGE HEADER
      ========================================== */}

      <div className="contract-service-page-header">

        <div>
          <div className="contract-service-title-row">

            <h1 className="contract-service-page-title">
              Contract of Service
            </h1>

            <span className="contract-service-total-number">
              {filteredContracts.length}
            </span>

          </div>

          <p className="contract-service-subtitle">
            Manage and monitor Contract of Service records.
          </p>
        </div>

      </div>


      {/* ==========================================
          STATISTICS
      ========================================== */}

      <div className="contract-service-stats-row">

        <div className="contract-stat-chip">
          <span className="contract-stat-label">
            Total
          </span>

          <span className="contract-stat-value">
            {contracts.length}
          </span>
        </div>


        <div className="contract-stat-chip contract-stat-active">
          <span className="contract-stat-label">
            Active
          </span>

          <span className="contract-stat-value">
            {activeContracts}
          </span>
        </div>


        <div className="contract-stat-chip contract-stat-expired">
          <span className="contract-stat-label">
            Expired
          </span>

          <span className="contract-stat-value">
            {expiredContracts}
          </span>
        </div>

      </div>


      {/* ==========================================
          TOOLBAR
      ========================================== */}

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

        operatingUnitOptions={
          operatingUnitOptions
        }

        statusOptions={
          statusOptions
        }

        placeOfAssignmentOptions={
          placeOfAssignmentOptions
        }
      />


      {/* ==========================================
          CONTRACT TABLE
      ========================================== */}

      <EmployeeTable
        columns={columns}
        data={filteredContracts}
        loading={loading}
        emptyMessage="No Contract of Service records found."
        onDelete={handleDelete}
      />

    </div>
  );
}