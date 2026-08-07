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
  operatingUnitOptions = [],
  statusOptions = [],
  placeOfAssignmentOptions = [],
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

      <FilterDropdown
        label="Operating Unit"
        value={operatingUnit}
        onChange={setOperatingUnit}
        options={operatingUnitOptions.map((option) => ({
          value: option.operating_unit_name,
          label: option.operating_unit_name,
        }))}
      />


      {/* ==========================================
          PLACE OF ASSIGNMENT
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
      <FilterDropdown
        label="Place of Assignment"
        value={placeOfAssignment}
        onChange={setPlaceOfAssignment}
        options={placeOfAssignmentOptions.map((option) => ({
          value: option.place_name,
          label: option.place_name,
        }))}
      />


      {/* ==========================================
          SEX
      ========================================== */}

      <FilterDropdown
        label="Sex"
        value={sex}
        onChange={setSex}
        options={[
          { value: "Male", label: "Male" },
          { value: "Female", label: "Female" },
        ]}
      />


      {/* ==========================================
          STATUS
      ========================================== */}

      <FilterDropdown
        label="Status"
        value={status}
        onChange={setStatus}
        options={statusOptions.map((option) => ({
          value: option.employment_status_name,
          label: option.employment_status_name,
        }))}
      />

    </div>

  );
}