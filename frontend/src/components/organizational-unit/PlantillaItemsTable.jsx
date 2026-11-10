import { useMemo, useState } from "react";
import { Search, SearchX, X } from "lucide-react";

import EmptyState from "../EmptyState";
import FilterDropdown from "../FilterDropdown";
import { POSITION_LEVELS } from "../../utils/organizationalUnits";

const LEVEL_OPTIONS = POSITION_LEVELS.map((level) => ({
  value: level.code,
  label: level.name,
}));

const STATUS_OPTIONS = [
  { value: "Occupied", label: "Occupied" },
  { value: "Vacant", label: "Vacant" },
];

const levelName = (code) =>
  POSITION_LEVELS.find((level) => level.code === code)?.name ?? code;

// The selected unit's plantilla items. Search matches the item
// number, position title or holder's name; the level and status
// dropdowns combine with it without resetting each other.
//
// `personnelName` is the holder the API resolved through
// official_employment for that exact plantilla item. Vacant items render
// the word "Vacant" there rather than a bare dash.
export default function PlantillaItemsTable({ unit }) {
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [status, setStatus] = useState("");

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();

    return unit.plantillaItems.filter((item) => {
      if (level && item.levelCode !== level) return false;
      if (status && item.status !== status) return false;
      if (!query) return true;

      return (
        item.itemNumber.toLowerCase().includes(query) ||
        item.positionTitle.toLowerCase().includes(query) ||
        Boolean(item.personnelName?.toLowerCase().includes(query))
      );
    });
  }, [unit, search, level, status]);

  const hasFilters = Boolean(search || level || status);

  const resetFilters = () => {
    setSearch("");
    setLevel("");
    setStatus("");
  };

  return (
    <section className="ou-table-panel" aria-label={`Plantilla items for ${unit.code}`}>
      <div className="ou-table-toolbar">
        <div className="ou-table-heading">
          <h4>
              {unit?.isAll
                ? "Plantilla Items (All Organizational Units)"
                : `Plantilla Items (${unit.code})`}
            </h4>
          <span
            className="ou-table-count"
            aria-label={`${visibleItems.length} of ${unit.plantillaItems.length} plantilla items shown`}
          >
            {visibleItems.length} of {unit.plantillaItems.length} plantilla items
          </span>
        </div>

        <div className="ou-table-controls">
          <div className="ou-search">
            <Search size={14} className="ou-search-icon" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search plantilla item or position title..."
              aria-label="Search plantilla items by item number or position title"
            />
            {search && (
              <button
                type="button"
                className="ou-search-clear"
                aria-label="Clear plantilla item search"
                onClick={() => setSearch("")}
              >
                <X size={12} />
              </button>
            )}
          </div>

          <FilterDropdown
            label="All Position Levels"
            allLabel="All Position Levels"
            value={level}
            onChange={setLevel}
            options={LEVEL_OPTIONS}
          />

          <FilterDropdown
            label="All Status"
            allLabel="All Status"
            value={status}
            onChange={setStatus}
            options={STATUS_OPTIONS}
          />

          <button
            type="button"
            className="ou-reset"
            onClick={resetFilters}
            disabled={!hasFilters}
          >
            Reset
          </button>
        </div>
      </div>

      <div className="ou-table-scroll">
        <table className="ou-table">
          <thead>
            <tr>
              <th scope="col" className="ou-col-index">
                #
              </th>
              <th scope="col" className="ou-col-personnel">
                Plantilla Employee Name
              </th>
              <th scope="col" className="ou-col-number">
                Plantilla Item Number
              </th>
              <th scope="col" className="ou-col-title">
                Plantilla Position Title
              </th>
              <th scope="col" className="ou-col-level">
                Position Level
              </th>
              <th scope="col" className="ou-col-status">
                Status
              </th>
            </tr>
          </thead>

          <tbody>
            {visibleItems.length === 0 ? (
              <tr>
                <td colSpan={6} className="ou-table-empty">
                  <EmptyState
                    icon={SearchX}
                    title="No plantilla items match the selected filters."
                    description="Try a different search term, position level or status."
                    compact
                  />
                </td>
              </tr>
            ) : (
              visibleItems.map((item, index) => (
                <tr key={item.id}>
                  <td className="ou-col-index">{index + 1}</td>
                  <td
                    className={
                      item.personnelName
                        ? "ou-employee-name"
                        : "ou-employee-name ou-employee-vacant"
                    }
                    title={item.personnelName || undefined}
                  >
                    {item.personnelName ||
                      (item.status === "Vacant" ? (
                        <span className="ou-status ou-status--vacant">Vacant</span>
                      ) : (
                        "—"
                      ))}
                  </td>
                  <td className="ou-item-number">{item.itemNumber}</td>
                  <td className="ou-position-title ou-col-title">{item.positionTitle}</td>
                  <td>
                    <span className="ou-level-pill" data-level={item.levelCode}>
                      {levelName(item.levelCode)}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`ou-status ou-status--${item.status.toLowerCase()}`}
                    >
                      {item.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
