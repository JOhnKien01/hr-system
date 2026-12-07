import FilterDropdown from "./FilterDropdown";

import "../../styles/components/Sorting.css";

export default function SortDropdown({
  options = [],
  sortConfig = { key: null, direction: "asc" },
  onSortKeyChange = () => {},
  onSortDirToggle = () => {},
  directionFormat = "alpha",
}) {
  const directionLabel =
    directionFormat === "alpha"
      ? sortConfig.key
        ? sortConfig.direction === "asc"
          ? "A - Z ↑"
          : "Z - A ↓"
        : "A - Z ↕"
      : sortConfig.key
        ? sortConfig.direction === "asc"
          ? "↑"
          : "↓"
        : "↕";

  return (
    <div className="employees-sort-control">
      {sortConfig.key && (
        <span className="employees-sort-label">Sort by:</span>
      )}

      <div className="employees-sort-group">
        <FilterDropdown
          label="Sort by"
          value={sortConfig.key || ""}
          onChange={onSortKeyChange}
          options={options}
        />

        <button
          type="button"
          className="employees-sort-dir"
          title={
            !sortConfig.key
              ? "Sort ascending by Employee Name"
              : sortConfig.direction === "asc"
                ? "Sorted ascending — click for descending"
                : "Sorted descending — click for ascending"
          }
          aria-label="Toggle sort direction"
          onClick={onSortDirToggle}
        >
          {directionLabel}
        </button>
      </div>
    </div>
  );
}
