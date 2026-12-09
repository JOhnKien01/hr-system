import { useMemo } from "react";
import { Building2, Layers } from "lucide-react";

import SearchBar from "../ui/SearchBar";

// Left column of the module: heading, a search by code or name,
// and the scrollable unit list with each unit's plantilla count.
export default function OrganizationalUnitSidebar({
  units,
  selectedCode,
  onSelect,
  search,
  onSearchChange,
}) {
  const visibleUnits = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return units;

    return units.filter((unit) =>
      [unit.code, unit.name, unit.sidebarLabel, unit.sidebarSubtitle].some(
        (value) => value?.toLowerCase().includes(query),
      ),
    );
  }, [units, search]);

  return (
    <aside className="ou-sidebar" aria-label="Organizational units">
      <div className="ou-sidebar-head">
        <h3>Organizational Units</h3>

        <SearchBar
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          onClear={() => onSearchChange("")}
          placeholder="Search by code or name..."
          ariaLabel="Search organizational units by code or name"
          clearLabel="Clear organizational unit search"
        />
      </div>

      <div className="ou-unit-list">
        {visibleUnits.length === 0 ? (
          <p className="ou-unit-empty">No organizational units match.</p>
        ) : (
          visibleUnits.map((unit) => {
            const isActive = unit.code === selectedCode;
            const Icon = unit.isAll ? Layers : Building2;

            return (
              <button
                key={unit.code}
                type="button"
                className={`ou-unit-item${unit.isAll ? " ou-unit-item--all" : ""}${
                  isActive ? " ou-unit-item--active" : ""
                }`}
                aria-pressed={isActive}
                onClick={() => onSelect(unit.code)}
              >
                <span className="ou-unit-icon" aria-hidden="true">
                  <Icon size={15} />
                </span>

                <span className="ou-unit-copy">
                  <span className="ou-unit-code">
                    {unit.sidebarLabel ?? unit.code}
                  </span>
                  <span className="ou-unit-name">
                    {unit.sidebarSubtitle ?? unit.name}
                  </span>
                </span>

                <span className="ou-unit-badge">
                  {unit.totalPlantillaItems}
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
