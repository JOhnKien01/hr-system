import "../styles/components/EmployeeToolbar.css";
import FilterDropdown from "./FilterDropdown";

export default function EmployeeToolbar({
  search,
  setSearch,
  operatingUnit,
  setOperatingUnit,
  status,
  setStatus,
  placeOfAssignment,
  setPlaceOfAssignment,
  sex,
  setSex,
  suspension,
  setSuspension,
  operatingUnitOptions = [],
  statusOptions = [],
  placeOfAssignmentOptions = [],
}) {
  const activeFilters = [
    search && { key: "search", label: search, clear: () => setSearch("") },
    operatingUnit && { key: "operatingUnit", label: operatingUnit, clear: () => setOperatingUnit("") },
    placeOfAssignment && { key: "placeOfAssignment", label: placeOfAssignment, clear: () => setPlaceOfAssignment("") },
    sex && { key: "sex", label: sex, clear: () => setSex("") },
    status && { key: "status", label: status, clear: () => setStatus("") },
    suspension && {
      key: "suspension",
      label: suspension === "suspended" ? "Currently Suspended" : "Not Suspended",
      clear: () => setSuspension(""),
    },
  ].filter(Boolean);

  const hasActiveFilters = activeFilters.length > 0;

  function resetFilters() {
    setSearch("");
    setOperatingUnit("");
    setStatus("");
    setPlaceOfAssignment("");
    setSex("");
    setSuspension("");
  }

  return (
    <div className="employees-toolbar-wrapper">
      <div className="employees-toolbar">
        <div className="employees-search-wrap">
          <input
            type="text"
            className="employees-search"
            placeholder="Search by name or item number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="employees-search-clear"
              aria-label="Clear search"
              onClick={() => setSearch("")}
            >
              ×
            </button>
          )}
        </div>

        <FilterDropdown
          label="Operating Unit"
          value={operatingUnit}
          onChange={setOperatingUnit}
          options={operatingUnitOptions.map((option) => ({
            value: option.operating_unit_name,
            label: option.operating_unit_name,
          }))}
        />

        <FilterDropdown
          label="Place of Assignment"
          value={placeOfAssignment}
          onChange={setPlaceOfAssignment}
          options={placeOfAssignmentOptions.map((option) => ({
            value: option.place_name,
            label: option.place_name,
          }))}
        />

        <FilterDropdown
          label="Sex"
          value={sex}
          onChange={setSex}
          options={[
            { value: "Male", label: "Male" },
            { value: "Female", label: "Female" },
          ]}
        />

        <FilterDropdown
          label="Status"
          value={status}
          onChange={setStatus}
          options={statusOptions.map((option) => ({
            value: option.employment_status_name,
            label: option.employment_status_name,
          }))}
        />

        <FilterDropdown
          label="Suspension"
          allLabel="All Suspensions"
          value={suspension}
          onChange={setSuspension}
          options={[
            { value: "suspended", label: "Currently Suspended" },
            { value: "not_suspended", label: "Not Suspended" },
          ]}
        />

        {hasActiveFilters && (
          <button type="button" className="employees-clear-all" onClick={resetFilters}>
            Clear all ({activeFilters.length})
          </button>
        )}
      </div>

      {hasActiveFilters && (
        <div className="employees-active-chips">
          {activeFilters.map((f) => (
            <button type="button" key={f.key} className="employees-chip" onClick={f.clear}>
              {f.label}
              <span className="employees-chip-x">×</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}