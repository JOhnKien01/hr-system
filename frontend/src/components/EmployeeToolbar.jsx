export default function EmployeeToolbar({
  search,
  setSearch,
  operatingUnit,
  setOperatingUnit,
  status,
  setStatus,
  operatingUnitOptions = [],
  statusOptions = [],
  onAddEmployee,
}) {
  return (

    <div className="employees-toolbar">

      {/* ==========================================
          SEARCH
      ========================================== */}

      <input
        type="text"
        className="employees-search"
        placeholder="Search by name or item number"
        value={search}
        onChange={(e) =>
          setSearch(e.target.value)
        }
      />


      {/* ==========================================
          OPERATING UNIT
      ========================================== */}

      <select
        className="employees-filter"
        value={operatingUnit}
        onChange={(e) =>
          setOperatingUnit(e.target.value)
        }
      >

        <option value="">
          Operating Unit
        </option>

        {operatingUnitOptions.map((option) => (

          <option
            key={option.operating_unit_id}
            value={option.operating_unit_name}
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
        onChange={(e) =>
          setStatus(e.target.value)
        }
      >

        <option value="">
          All Status
        </option>

        {statusOptions.map((option) => (

          <option
            key={option.employment_status_code}
            value={option.employment_status_name}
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