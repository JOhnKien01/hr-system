import { useEffect, useMemo, useState } from "react";
import { Clock, SearchX } from "lucide-react";

import EmptyState from "./EmptyState";
import FilterDropdown from "./FilterDropdown";
import { buildRetirementRows, formatLongDate } from "../utils/retirement";

// =========================================================
// RETIREMENT MONITORING CARD
//
// Watches active employees aged 60+ (official + contract).
// Ages, categories and milestone dates are computed from the
// employee's date of birth against today — nothing is stored.
//   60–64 → Optional Retirement
//   65+   → Mandatory Retirement
// Invalid or missing birth dates are ignored here; the
// backend already excludes them from the payload.
// =========================================================

const TABS = [
  { key: "all", label: "All" },
  { key: "Optional", label: "Optional Retirement (60–64)" },
  { key: "Mandatory", label: "Mandatory Retirement (65)" },
];

const SORT_OPTIONS = [
  { value: "retirement", label: "Retirement date (soonest)" },
  { value: "age-desc", label: "Age (oldest first)" },
  { value: "age-asc", label: "Age (youngest first)" },
];

const CATEGORY_COLORS = {
  Optional: "#f59e0b",
  Mandatory: "#ef4444",
};

// `onViewChange` (optional) reports what the card is showing — the active
// category, search and the rows on screen — so the dashboard PDF can export
// the very list the officer sees.
export default function RetirementMonitoringCard({ employees, onViewChange }) {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("retirement");

  const rows = useMemo(() => buildRetirementRows(employees), [employees]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      Optional: rows.filter((row) => row.category === "Optional").length,
      Mandatory: rows.filter((row) => row.category === "Mandatory").length,
    }),
    [rows],
  );

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filtered = rows.filter(
      (row) =>
        (tab === "all" || row.category === tab) &&
        (!query || row.fullName.toLowerCase().includes(query)),
    );

    return filtered.sort((a, b) => {
      if (sort === "age-desc") return b.age - a.age || a.fullName.localeCompare(b.fullName);
      if (sort === "age-asc") return a.age - b.age || a.fullName.localeCompare(b.fullName);
      return a.milestone - b.milestone || a.fullName.localeCompare(b.fullName);
    });
  }, [rows, tab, search, sort]);

  useEffect(() => {
    onViewChange?.({ tab, tabLabel: TABS.find((t) => t.key === tab)?.label, search, rows: visibleRows });
  }, [onViewChange, tab, search, visibleRows]);

  return (
    <div className="dashboard-card retirement-card">
      <div className="card-header">
        <div className="retirement-title">
          <Clock size={18} strokeWidth={2} aria-hidden="true" />
          <h3>Retirement Monitoring</h3>
        </div>
        <span>
          {rows.length} {rows.length === 1 ? "employee" : "employees"}
        </span>
      </div>

      <div className="retirement-toolbar">
        <div className="retirement-controls">
          <input
            type="search"
            className="retirement-search"
            placeholder="Search by name…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search employees by name"
          />
        </div>

        <div className="retirement-tabs" role="tablist" aria-label="Retirement category">
          {TABS.map((option) => (
            <button
              key={option.key}
              type="button"
              role="tab"
              aria-selected={tab === option.key}
              className={
                "retirement-tab" + (tab === option.key ? " retirement-tab-active" : "")
              }
              onClick={() => setTab(option.key)}
            >
              {option.label}
              <span className="retirement-tab-count">{counts[option.key]}</span>
            </button>
          ))}
        </div>

        <div className="retirement-sort-wrap">
          <FilterDropdown
            label="Sort by"
            value={sort}
            onChange={setSort}
            options={SORT_OPTIONS}
          />
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No employees match."
          description={
            rows.length === 0
              ? "No active employee has reached retirement age (60) yet."
              : "Try a different category or search term."
          }
          compact
        />
      ) : (
        <div className="retirement-list">
          {visibleRows.map((row) => (
            <div className="retirement-row" key={row.employeeId}>
              <div>
                <h4 className="retirement-name">{row.fullName}</h4>
                <p className="retirement-meta">
                  Age: {row.age}  ;  Born: {row.dobLabel}
                </p>
              </div>

              <div className="retirement-row-side">
                <span
                  className="retirement-badge"
                  style={{ "--badge-color": CATEGORY_COLORS[row.category] }}
                >
                  {row.category === "Optional" ? "Optional (60–64)" : "Mandatory (65)"}
                </span>
                <span className="retirement-milestone">
                  {row.milestoneReached
                    ? `Reached 65 on ${formatLongDate(row.milestone)}`
                    : `Turns 65 on ${formatLongDate(row.milestone)}`}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
