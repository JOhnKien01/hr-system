export default function EmployeeToolbar({
  search,
  setSearch,
  operatingUnit,
  setOperatingUnit,
  status,
  setStatus,
  operatingUnitOptions = [],
  statusOptions = [],
  employeeCount,
  onAddEmployee,
}) {
  return (
    <div className="employees-toolbar">

      {/* ==========================================
          TITLE
      ========================================== */}

      <h1 className="employees-title">
        Employees{" "}

        <span className="employees-count-badge">
          ({employeeCount})
        </span>
      </h1>

      {/* ==========================================
          SEARCH
      ========================================== */}

      <input
        type="text"
        className="employees-search"
        placeholder="Search by name or item number"
        value={search}
        onChange={(event) =>
          setSearch(event.target.value)
        }
      />

      {/* ==========================================
          OPERATING UNIT
      ========================================== */}

      <select
        className="employees-filter"
        value={operatingUnit}
        onChange={(event) =>
          setOperatingUnit(
            event.target.value
          )
        }
      >
        <option value="">
          Operating Unit
        </option>

        {operatingUnitOptions.map((option) => (
          <option
            key={
              option.operating_unit_id
            }
            value={
              option.operating_unit_name
            }
          >
            {option.operating_unit_name}
          </option>
        ))}
      </select>

      {/* ==========================================
          STATUS
      ========================================== */}

      <select
        className="employees-filter"
        value={status}
        onChange={(event) =>
          setStatus(
            event.target.value
          )
        }
      >
        <option value="">
          Status
        </option>

        {statusOptions.map((option) => (
          <option
            key={
              option.employment_status_code
            }
            value={
              option.employment_status_name
            }
          >
            {option.employment_status_name}
          </option>
        ))}
      </select>

      {/* ==========================================
          ADD EMPLOYEE
      ========================================== */}

      <button
        type="button"
        className="add-employee-btn"
        onClick={onAddEmployee}
      >
        + Add Employee
      </button>

    </div>
  );
}