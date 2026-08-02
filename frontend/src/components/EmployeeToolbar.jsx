export default function EmployeeToolbar({
  search,
  setSearch,
  operatingUnit,
  setOperatingUnit,
  status,
  setStatus,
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
        placeholder="Search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <select
        className="employees-filter"
        value={operatingUnit}
        onChange={(e) => setOperatingUnit(e.target.value)}
      >
        <option value="">Place of Assignment</option>
      </select>

      <select
        className="employees-filter"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">Status</option>
      </select>

      <button className="add-employee-btn" onClick={onAddEmployee}>
        + Add Employee
      </button>
    </div>
  );
}
