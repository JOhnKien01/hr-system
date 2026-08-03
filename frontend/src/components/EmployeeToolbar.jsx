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
      <h1 className="employees-title">
        Employees <span className="employees-count-badge">({employeeCount})</span>
      </h1>

      <input
        type="text"
        className="employees-search"
        placeholder="Search by name or item number"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <select
        className="employees-filter"
        value={operatingUnit}
        onChange={(e) => setOperatingUnit(e.target.value)}
      >
        <option value="">Operating Unit</option>
        {operatingUnitOptions.map((o) => (
          <option key={o.operating_unit_id} value={o.operating_unit_name}>
            {o.operating_unit_name}
          </option>
        ))}
      </select>

      <select
        className="employees-filter"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">Status</option>
        {statusOptions.map((s) => (
          <option key={s.employment_status_code} value={s.employment_status_name}>
            {s.employment_status_name}
          </option>
        ))}
      </select>

      <button className="add-employee-btn" onClick={onAddEmployee}>
        + Add Employee
      </button>
    </div>
  );
}