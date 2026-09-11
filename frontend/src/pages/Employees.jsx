import { useEffect, useState, useMemo } from "react";

import AddForm from "../components/Addform";
import EmployeeTable from "../components/EmployeeTable";
import EmployeeToolbar from "../components/EmployeeToolbar";
import EmployeeLoader from "../components/EmployeeLoader";
import ConfirmDialog from "../components/ConfirmDialog";

import {
  getAllEmployees,
  getDropdownOptions,
  deleteEmployee,
} from "../api/employeeApi";

import { Helmet } from "react-helmet-async";

import "../styles/pages/Employees.css";
import "../styles/pages/Dashboard.css";

const SUSPENSION_STORAGE_KEY = "hr-system:suspensions";

function getStoredSuspensions() {
  try {
    return JSON.parse(localStorage.getItem(SUSPENSION_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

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

  const [isOpen, setIsOpen] = useState(false);

  const [search, setSearch] = useState("");

  const [operatingUnit, setOperatingUnit] = useState("");

  const [status, setStatus] = useState("");

  const [placeOfAssignment, setPlaceOfAssignment] = useState("");

  const [sex, setSex] = useState("");

  const [employees, setEmployees] = useState([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState(null);

  // Employee IDs currently being deleted — lets the table/row disable or
  // gray itself out mid-request instead of the click feeling like a no-op.
  const [deletingIds, setDeletingIds] = useState(() => new Set());

  // Employee pending deletion — shown in ConfirmDialog
  const [employeeToDelete, setEmployeeToDelete] = useState(null);

  const [operatingUnitOptions, setOperatingUnitOptions] = useState([]);

  const [statusOptions, setStatusOptions] = useState([]);

  const [placeOfAssignmentOptions, setPlaceOfAssignmentOptions] = useState([]);

  // ==========================================
  // LOAD EMPLOYEES
  //
  // Reusable async loader — used both by the
  // initial-load effect (with a cancellation guard,
  // via isCancelled) and by handleEmployeeAdded,
  // which calls it directly from an event handler
  // where a cancellation guard isn't needed.
  // ==========================================

  const fetchEmployees = async (isCancelled = () => false) => {
    await Promise.resolve(); // defer so setState below isn't sync w/ the effect call stack

    setLoading(true);

    setError(null);

    try {
      const data = await getAllEmployees();
      const storedSuspensions = getStoredSuspensions();
      const employeesWithSuspensions = data.map((employee) => {
        const employeeWithSuspension = {
          ...employee,
          suspension:
            employee.suspension ||
            storedSuspensions[employee.employee_id] ||
            null,
        };

        return {
          ...employeeWithSuspension,
          is_currently_suspended: hasCurrentSuspension(employeeWithSuspension),
        };
      });

      if (!isCancelled()) {
        setEmployees(employeesWithSuspensions);
      }
    } catch (err) {
      if (!isCancelled()) {
        setError(err.message);
      }
    } finally {
      if (!isCancelled()) {
        setLoading(false);
      }
    }
  };

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchEmployees(() => cancelled);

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

  // ==========================================
  // DELETE EMPLOYEE
  //
  // The table calls onDelete(employeeObj) which
  // opens the ConfirmDialog. Only the confirm
  // handler hits the API.
  // ==========================================

  const handleDeleteEmployee = async (employeeId) => {
    setDeletingIds((prev) => new Set(prev).add(employeeId));

    try {
      await deleteEmployee(employeeId);

      setEmployees((currentEmployees) =>
        currentEmployees.filter(
          (employee) => employee.employee_id !== employeeId,
        ),
      );
    } catch (err) {
      alert(`Failed to delete employee: ${err.message}`);
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(employeeId);
        return next;
      });
    }
  };

  // ==========================================
  // TABLE COLUMNS
  // ==========================================

  const columns = [
    {
      key: "plantilla_item_no",
      label: "Plantilla Item Number",
    },

    {
      key: "position_title",
      label: "Position Title",
    },

    {
      key: "full_name",
      label: "Full Name",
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
      key: "sex",
      label: "Sex",
    },


    {
      key: "employment_status_name",
      label: "Status",
      render: (employee) => employee.employment_status_name || "N/A",
    },
  ];

  // ==========================================
  // FILTER EMPLOYEES
  // ==========================================

  const filteredEmployees = employees.filter((employee) => {
    const searchValue = search.toLowerCase();

    const matchesSearch =
      !search ||
      employee.full_name?.toLowerCase().includes(searchValue) ||
      employee.plantilla_item_no?.toLowerCase().includes(searchValue);

    const matchesOperatingUnit =
      !operatingUnit || employee.operating_unit_name === operatingUnit;

    const matchesStatus = !status || employee.employment_status_name === status;

    const matchesPlaceOfAssignment =
      !placeOfAssignment || employee.place_name === placeOfAssignment;

    const matchesSex = !sex || employee.sex === sex;

    return (
      matchesSearch &&
      matchesOperatingUnit &&
      matchesStatus &&
      matchesPlaceOfAssignment &&
      matchesSex
    );
  });

  // ==========================================
  // TOTAL EMPLOYEE COUNT
  //
  // This is based on ALL employees,
  // not the filtered result.
  // ==========================================

  const totalEmployees = employees.length;

  // ==========================================
  // SEX & STATUS BREAKDOWN
  //
  // Also based on ALL employees, not the
  // filtered result, same as totalEmployees.
  // ==========================================

  const employeeStats = useMemo(() => {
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
        <title>Employees | DOTr Human Resource Information System</title>
      </Helmet>

      {loading ? (
        <EmployeeLoader />
      ) : (
        <div className="employees-page-shell">
          <div className="employees-page-header">
            <h1 className="employees-page-title">
              <span>Employees</span>

              <span className="employees-total-number">{totalEmployees}</span>
            </h1>

            <button
              type="button"
              className="add-employee-btn"
              onClick={() => setIsOpen(true)}
            >
              + Add Employee
            </button>
          </div>

          {/* ====================================
            SEX & STATUS STATS
        ==================================== */}

          <div className="employees-stats-row">
            <button
              type="button"
              className={
                "stat-chip stat-chip-male" +
                (sex === "Male" ? " stat-chip-active" : "")
              }
              title={
                sex === "Male"
                  ? "Click to remove Male filter"
                  : "Filter by Male"
              }
              onClick={() => setSex(sex === "Male" ? "" : "Male")}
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
                (sex === "Female" ? " stat-chip-active" : "")
              }
              title={
                sex === "Female"
                  ? "Click to remove Female filter"
                  : "Filter by Female"
              }
              onClick={() => setSex(sex === "Female" ? "" : "Female")}
            >
              <span className="stat-chip-label">Female</span>
              <span className="stat-chip-value">
                {employeeStats.bySex.Female}
              </span>
            </button>

            {statusStats.map((stat) => (
              <button
                type="button"
                className={
                  "stat-chip stat-chip-status" +
                  (status === stat.label ? " stat-chip-active" : "")
                }
                key={stat.label}
                title={
                  status === stat.label
                    ? `Click to remove ${stat.label} filter`
                    : `Filter by ${stat.label}`
                }
                onClick={() =>
                  setStatus(status === stat.label ? "" : stat.label)
                }
              >
                <span className="stat-chip-label">{stat.label}</span>
                <span className="stat-chip-value">{stat.count}</span>
              </button>
            ))}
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
              operatingUnitOptions={operatingUnitOptions}
              statusOptions={statusOptions}
              placeOfAssignmentOptions={placeOfAssignmentOptions}
              onAddEmployee={() => setIsOpen(true)}
            />

            {/* ==================================
              ERROR
          ================================== */}

            {error ? (
              <p
                className="no-data"
                style={{
                  padding: 24,
                }}
              >
                Failed to load employees: {error}
              </p>
            ) : (
              <EmployeeTable
                columns={columns}
                data={filteredEmployees}
                loading={loading}
                onDelete={(employee) => setEmployeeToDelete(employee)}
                deletingIds={deletingIds}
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

            <ConfirmDialog
              open={Boolean(employeeToDelete)}
              title="Delete Employee"
              message={
                employeeToDelete
                  ? `Are you sure you want to delete ${employeeToDelete.full_name}? This action cannot be undone.`
                  : ""
              }
              confirmLabel="Delete"
              busy={employeeToDelete && deletingIds.has(employeeToDelete.employee_id)}
              onConfirm={() => {
                if (employeeToDelete) {
                  handleDeleteEmployee(employeeToDelete.employee_id);
                  setEmployeeToDelete(null);
                }
              }}
              onCancel={() => setEmployeeToDelete(null)}
            />
          </div>
        </div>
      )}
    </>
  );
}
