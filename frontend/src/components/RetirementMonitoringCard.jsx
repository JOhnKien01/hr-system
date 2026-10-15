import { useMemo, useState } from "react";
import { Clock, SearchX } from "lucide-react";

import EmptyState from "./EmptyState";
import FilterDropdown from "./FilterDropdown";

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

// Manual "YYYY-MM-DD" parse — avoids the UTC shift a plain
// new Date("YYYY-MM-DD") string parse can introduce.
function parseDob(dateString) {
  const [year, month, day] = String(dateString || "").split("-").map(Number);
  if (!year || !month || !day) return null;
  const dob = new Date(year, month - 1, day);
  return Number.isNaN(dob.getTime()) ? null : dob;
}

function ageOn(dob, today) {
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age;
}

function milestoneDate(dob, targetAge) {
  return new Date(dob.getFullYear() + targetAge, dob.getMonth(), dob.getDate());
}

function formatLongDate(date) {
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function RetirementMonitoringCard({ employees }) {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("retirement");

  const rows = useMemo(() => {
    const today = new Date();

    return (employees || [])
      .map((employee) => {
        const dob = parseDob(employee.date_of_birth);
        if (!dob) return null;

        const age = ageOn(dob, today);
        if (age < 60) return null;

        const category = age >= 65 ? "Mandatory" : "Optional";
        // Next age milestone is always 65: Optional employees see the
        // date they will reach it, Mandatory employees the date they did.
        const milestone = milestoneDate(dob, 65);

        return {
          employeeId: employee.employee_id,
          employmentType: employee.employment_type,
          fullName: employee.full_name,
          place: employee.place || "Unassigned",
          age,
          category,
          dobLabel: formatLongDate(dob),
          milestone,
          milestoneReached: milestone <= today,
        };
      })
      .filter(Boolean);
  }, [employees]);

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
                  Age {row.age} · Born {row.dobLabel} · {row.place}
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
