import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  ArrowDown,
  ArrowUp,
  BriefcaseBusiness,
} from "lucide-react";

import EmptyState from "../components/ui/EmptyState";
import SearchBar from "../components/ui/SearchBar";
import FilterDropdown from "../components/ui/FilterDropdown";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
/* Action column removed: rows open full history; details drawer/edit were unused here. */
import { getPositionHistory } from "../api/positionHistoryApi";
import { nextSortConfig } from "../utils/tableSort";
import useDropdown from "../hooks/useDropdown";

import "../styles/pages/PositionHistory.css";
import "../styles/pages/ContractOfService.css";
import "../styles/components/ContractServiceToolbar.css";
import "../styles/components/EmployeeToolbar.css";

// The listing URL (filters included) is remembered so the detail page's back
// action restores the exact view even after a browser refresh.
const HISTORY_STORAGE_KEY = "positionHistory:listUrl";

const FILTER_KEYS = [
  "search",
  "operatingUnit",
  "employmentStatus",
  "occupancy",
];

const EMPTY_FILTERS = {
  search: "",
  operatingUnit: "",
  employmentStatus: "",
  occupancy: "",
};

const OCCUPANCY_OPTIONS = [
  { value: "occupied", label: "Occupied" },
  { value: "vacant", label: "Vacant" },
];

// Layout of the advanced filter panel: one checkbox per filter, and the
// option list is shown only while that filter is checked (same as Employees).
const FILTER_GROUPS = [
  { title: "Organization", keys: ["operatingUnit"] },
  { title: "Employment", keys: ["employmentStatus"] },
  { title: "Position", keys: ["occupancy"] },
];

const EMPTY_MODAL_DRAFT = {
  operatingUnit: "",
  employmentStatus: "",
  occupancy: "",
};

function readFilters(searchParams) {
  const filters = { ...EMPTY_FILTERS };
  for (const key of FILTER_KEYS) {
    filters[key] = searchParams.get(key) || "";
  }
  return filters;
}

function sortableValue(position, key) {
  switch (key) {
    case "itemNumber":
      return position.itemNumber || "";
    case "positionTitle":
      return position.positionTitle || "";
    case "salaryGrade": {
      if (position.salaryGrade === null || position.salaryGrade === undefined) return null;
      const value = Number(position.salaryGrade);
      return Number.isFinite(value) ? value : null;
    }
    case "operatingUnit":
      return position.operatingUnit || "";
    case "currentEmployee":
      return position.currentEmployee?.fullName || "";
    case "previousCount":
      return (position.currentEmployee ? 1 : 0) + (position.previousHoldersCount ?? 0);
    case "status":
      return position.positionStatus || "";
    default:
      return position.positionTitle || "";
  }
}

function comparePositions(a, b, key) {
  const left = sortableValue(a, key);
  const right = sortableValue(b, key);

  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;

  if (typeof left === "number" && typeof right === "number") return left - right;

  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function SortHeader({ label, columnKey, sort, onSort, className = "" }) {
  const active = sort.key === columnKey;

  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className={`ph-sort-header${active ? " is-active" : ""}`}
        onClick={() => onSort(columnKey)}
      >
        <span>{label}</span>
        {active && sort.direction === "asc" ? (
          <ArrowUp size={12} aria-hidden="true" />
        ) : active ? (
          <ArrowDown size={12} aria-hidden="true" />
        ) : null}
      </button>
    </th>
  );
}

export default function PositionHistory({
  embedded = false,
  title = "Position Title History",
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const [draft, setDraft] = useState(filters);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [sort, setSort] = useState(() => {
    try {
      const saved = window.localStorage.getItem("positionHistory.sort");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.key === "string") {
          return { key: parsed.key, direction: parsed.direction === "desc" ? "desc" : "asc" };
        }
      }
    } catch {
      // ignore malformed storage
    }
    return { key: "positionTitle", direction: "asc" };
  });

  useEffect(() => {
    try {
      window.localStorage.setItem("positionHistory.sort", JSON.stringify(sort));
    } catch {
      // ignore storage errors
    }
  }, [sort]);

  // Text fields are debounced into the URL; the URL stays the single source of
  // truth so a refresh or Back restores the same filters.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      for (const key of FILTER_KEYS) {
        if (draft[key]) next.set(key, draft[key]);
        else next.delete(key);
      }
      if (next.toString() !== searchParams.toString()) {
        setSearchParams(next, { replace: true });
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [draft, searchParams, setSearchParams]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      // Only the first load shows the full page loader; filter changes keep the
      // current table visible while the new result arrives.
      if (!data) setLoading(true);
      setError(null);

      try {
        const result = await getPositionHistory(filters);
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // `data` only decides which spinner style is used; re-running on it would
    // loop forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  const summary = data?.summary || { total: 0 };
  const positions = useMemo(() => data?.positions || [], [data]);
  const filterOptions = data?.filters || { operatingUnits: [], employmentStatuses: [] };

  const sortedPositions = useMemo(() => {
    if (!sort.key) return positions;
    const factor = sort.direction === "asc" ? 1 : -1;
    return [...positions].sort((a, b) => comparePositions(a, b, sort.key) * factor);
  }, [positions, sort]);

  const tableScrollRef = useRef(null);

  const setFilter = (key, value) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };

  const clearFilters = () => {
    setDraft({ ...EMPTY_FILTERS });
    const next = new URLSearchParams(searchParams);
    for (const key of FILTER_KEYS) next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const [advancedOpen, setAdvancedOpen] = useDropdown();
  const filtersBtnRef = useRef(null);
  const panelRef = useRef(null);
  const [panelStyle, setPanelStyle] = useState({});
  const [advancedSearch, setAdvancedSearch] = useState("");
  const [modalDraft, setModalDraft] = useState({ ...EMPTY_MODAL_DRAFT });
  const [enabledFilters, setEnabledFilters] = useState(new Set());

  // The panel edits a copy; nothing reaches the page (or the URL) until
  // "Apply Filters" is pressed.
  const openAdvanced = () => {
    const nextEnabled = new Set();
    const nextDraft = { ...EMPTY_MODAL_DRAFT };
    for (const key of Object.keys(EMPTY_MODAL_DRAFT)) {
      if (draft[key]) {
        nextEnabled.add(key);
        nextDraft[key] = draft[key];
      }
    }
    setEnabledFilters(nextEnabled);
    setModalDraft(nextDraft);
    setAdvancedSearch("");
    setAdvancedOpen(true);
  };

  const applyAdvanced = () => {
    for (const key of Object.keys(EMPTY_MODAL_DRAFT)) {
      setFilter(key, enabledFilters.has(key) ? modalDraft[key] : "");
    }
    setAdvancedOpen(false);
  };

  const resetAdvanced = () => {
    setEnabledFilters(new Set());
    setModalDraft({ ...EMPTY_MODAL_DRAFT });
  };

  const toggleFilter = (key, checked) => {
    setEnabledFilters((previous) => {
      const next = new Set(previous);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
    if (!checked) setModalDraft((previous) => ({ ...previous, [key]: "" }));
  };

  // Each filter keeps one value (the server matches a single value), so a new
  // tick in a group replaces the previous value in that group.
  const toggleValue = (key, value) => {
    setModalDraft((previous) => ({ ...previous, [key]: previous[key] === value ? "" : value }));
  };

  const filterItems = {
    operatingUnit: {
      label: "Operating Unit",
      options: filterOptions.operatingUnits || [],
    },
    employmentStatus: {
      label: "Employment Status",
      options: filterOptions.employmentStatuses || [],
    },
    occupancy: {
      label: "Position Occupancy",
      options: OCCUPANCY_OPTIONS,
    },
  };

  const advancedTerm = advancedSearch.trim().toLowerCase();
  const visibleFilterGroups = FILTER_GROUPS.map((group) => {
    const keys = group.keys.filter((key) => {
      if (!advancedTerm) return true;
      return (
        filterItems[key].label.toLowerCase().includes(advancedTerm) ||
        group.title.toLowerCase().includes(advancedTerm)
      );
    });
    if (keys.length === 0) return null;
    return { ...group, keys };
  }).filter(Boolean);

  const positionPanel = useCallback(() => {
    if (!filtersBtnRef.current) return;
    const btn = filtersBtnRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelWidth = Math.min(640, vw * 0.92);
    let left = btn.right - panelWidth;
    if (left < 8) left = 8;
    if (left + panelWidth > vw - 8) left = vw - panelWidth - 8;

    const estimatedHeight = 460;
    let top = btn.bottom + 4;
    let maxHeight = vh - top - 12;
    if (maxHeight < 220 || top + estimatedHeight > vh) {
      top = btn.top - estimatedHeight - 4;
      if (top < 8) top = 8;
      maxHeight = btn.top - top - 4;
    }
    if (maxHeight < 200) maxHeight = 200;
    if (maxHeight > vh - 32) maxHeight = vh - 32;

    setPanelStyle({
      position: "fixed",
      top: `${top}px`,
      left: `${left}px`,
      width: `${panelWidth}px`,
      maxHeight: `${maxHeight}px`,
    });
  }, []);

  useEffect(() => {
    if (!advancedOpen) return;
    positionPanel();
    const onResize = () => positionPanel();
    const onScroll = () => positionPanel();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [advancedOpen, positionPanel]);

  useEffect(() => {
    if (!advancedOpen) return;
    function handleClickOutside(e) {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target) &&
        filtersBtnRef.current &&
        !filtersBtnRef.current.contains(e.target)
      ) {
        setAdvancedOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [advancedOpen, setAdvancedOpen]);

  const activeFilterList = useMemo(() => {
    const list = [];
    if (draft.search) list.push({ key: "search", label: draft.search });
    if (draft.operatingUnit) list.push({ key: "operatingUnit", label: `Operating Unit: ${draft.operatingUnit}` });
    if (draft.employmentStatus) list.push({ key: "employmentStatus", label: `Employment Status: ${draft.employmentStatus}` });
    if (draft.occupancy) list.push({ key: "occupancy", label: `Position Occupancy: ${draft.occupancy}` });
    return list;
  }, [draft]);

  const clearOneFilter = (key) => {
    setFilter(key, "");
  };

  const handleSort = (key) => {
    setSort((previous) => nextSortConfig(previous, key));
  };

  const currentListUrl = `${location.pathname}${
    searchParams.toString() ? `?${searchParams}` : ""
  }`;

  const openFullHistory = (position) => {
    if (position.plantillaId === undefined || position.plantillaId === null) return;

    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, currentListUrl);
    } catch {
      // Storage is a convenience only; router state still carries the URL.
    }

    navigate(`/position-history/${position.plantillaId}${location.search || ""}`, {
      state: { listUrl: currentListUrl },
    });
  };

  return (
    <>
      {!embedded && (
        <Helmet>
          <title>Position Title History | DOTr Human Resource Information System</title>
        </Helmet>
      )}

      <div className="ph-list-page">
        <header className="ph-header">
          <div className="ph-heading">
            <h1 className="ph-title">{title}</h1>
            <span className="contract-service-total-number">{summary.total}</span>
          </div>
        </header>

        <div className="contract-service-toolbar-wrapper">
          <div className="contract-service-toolbar search-filter-row">
            <SearchBar
              className="search-bar--uppercase"
              value={draft.search}
              onChange={(event) => setFilter("search", event.target.value)}
              placeholder="Search position title, plantilla item number, or employee name"
              ariaLabel="Search by position title, plantilla item number, or employee name"
            />

            <div className="contract-service-filter">
              <FilterDropdown
                label="Operating Unit"
                allLabel="All operating units"
                value={draft.operatingUnit}
                onChange={(value) => setFilter("operatingUnit", value)}
                options={filterOptions.operatingUnits}
              />
            </div>

            <div className="contract-service-filter">
              <FilterDropdown
                label="Employment Status"
                allLabel="All statuses"
                value={draft.employmentStatus}
                onChange={(value) => setFilter("employmentStatus", value)}
                options={filterOptions.employmentStatuses}
              />
            </div>

            <div className="contract-service-filter">
              <FilterDropdown
                label="Position Occupancy"
                allLabel="All positions"
                value={draft.occupancy}
                onChange={(value) => setFilter("occupancy", value)}
                options={OCCUPANCY_OPTIONS}
              />
            </div>

            <div className="employees-toolbar-actions">
              <button
                type="button"
                ref={filtersBtnRef}
                className={`employees-filters-btn${advancedOpen ? " active" : ""}`}
                onClick={() => (advancedOpen ? setAdvancedOpen(false) : openAdvanced())}
                aria-expanded={advancedOpen}
                aria-haspopup="dialog"
              >
                <span>Filters</span>
                {activeFilterList.length > 0 && (
                  <span className="employees-filters-count">{activeFilterList.length}</span>
                )}
              </button>
            </div>

          </div>

          {activeFilterList.length > 0 && (
            <div className="employees-active-chips">
              {activeFilterList.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  className="employees-chip"
                  onClick={() => clearOneFilter(filter.key)}
                >
                  {filter.label}
                  <span className="employees-chip-x">×</span>
                </button>
              ))}
              <button type="button" className="employees-clear-all" onClick={clearFilters}>
                Clear all
              </button>
            </div>
          )}

          {advancedOpen && (
            <div
              ref={panelRef}
              className="employees-advanced-panel"
              role="dialog"
              aria-label="Filter positions"
              style={panelStyle}
            >
              <div className="employees-advanced-header">
                <h4>Filter positions</h4>
                <button
                  type="button"
                  className="employees-advanced-close"
                  aria-label="Close advanced filters"
                  onClick={() => setAdvancedOpen(false)}
                >
                  ×
                </button>
              </div>

              <SearchBar
                placeholder="Search filters..."
                value={advancedSearch}
                onChange={(event) => setAdvancedSearch(event.target.value)}
              />

              <div className="employees-advanced-body">
                {visibleFilterGroups.map((group) => (
                  <div className="employees-advanced-group" key={group.title}>
                    <div className="employees-advanced-group-title">{group.title}</div>
                    {group.keys.map((key) => {
                      const item = filterItems[key];
                      const isChecked = enabledFilters.has(key);
                      return (
                        <div className="employees-advanced-field" key={key}>
                          <label className="employees-advanced-checkbox-label">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(event) => toggleFilter(key, event.target.checked)}
                            />
                            <span>{item.label}</span>
                          </label>
                          {isChecked && (
                            <div className="employees-advanced-options">
                              {item.options.map((option) => (
                                <label key={option.value} className="employees-advanced-option">
                                  <input
                                    type="checkbox"
                                    checked={modalDraft[key] === option.value}
                                    onChange={() => toggleValue(key, option.value)}
                                  />
                                  <span>{option.label}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              <div className="employees-advanced-footer">
                <button type="button" className="employees-advanced-reset" onClick={resetAdvanced}>
                  Reset
                </button>
                <button type="button" className="employees-advanced-apply" onClick={applyAdvanced}>
                  Apply Filters
                </button>
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <PageLoader message="Loading plantilla positions..." />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Couldn't load position history"
            detail={error}
          />
        ) : (
          <div className="ph-table-card">
            <div className="ph-table-scroll" ref={tableScrollRef}>
              <table className="ph-table">
                <colgroup>
                  <col className="ph-col-no" />
                  <col className="ph-col-item" />
                  <col className="ph-col-title" />
                  <col className="ph-col-grade" />
                  <col className="ph-col-unit" />
                  <col className="ph-col-holder" />
                  <col className="ph-col-count" />
                  <col className="ph-col-status" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="ph-col-no">No.</th>
                    <SortHeader label="Plantilla Item Number" columnKey="itemNumber" sort={sort} onSort={handleSort} />
                    <SortHeader label="Position Title" columnKey="positionTitle" sort={sort} onSort={handleSort} />
                    <SortHeader label="Salary Grade" columnKey="salaryGrade" sort={sort} onSort={handleSort} />
                    <SortHeader label="Operating Unit" columnKey="operatingUnit" sort={sort} onSort={handleSort} />
                    <SortHeader label="Current Employee" columnKey="currentEmployee" sort={sort} onSort={handleSort} />
                    <SortHeader label="Total Incumbents" columnKey="previousCount" sort={sort} onSort={handleSort} />
                    <SortHeader label="Position Status" columnKey="status" sort={sort} onSort={handleSort} />
                  </tr>
                </thead>

                <tbody>
                  {sortedPositions.map((position, index) => (
                    <tr
                      key={position.plantillaId}
                      className="ph-row"
                      tabIndex={0}
                      onClick={() => openFullHistory(position)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openFullHistory(position);
                        }
                      }}
                    >
                      <td className="ph-col-no">{index + 1}</td>
                      <td className="ph-item-number">
                        {position.itemNumber || <span className="ph-missing">Not available</span>}
                      </td>
                      <td className="ph-position-title">{position.positionTitle}</td>
                      <td>
                        {position.salaryGrade !== null && position.salaryGrade !== undefined ? (
                          position.salaryGrade
                        ) : (
                          <span className="ph-missing">Not available</span>
                        )}
                      </td>
                      <td>{position.operatingUnit || <span className="ph-missing">Not recorded</span>}</td>
                      <td>
                        {position.currentEmployee ? (
                          position.currentEmployee.personnelId !== null ? (
                            <Link
                              className="ph-person-link"
                              to={`/employee/${position.currentEmployee.personnelId}`}
                              state={{ returnTo: currentListUrl }}
                              onClick={(event) => event.stopPropagation()}
                            >
                              {position.currentEmployee.fullName}
                            </Link>
                          ) : (
                            position.currentEmployee.fullName
                          )
                        ) : (
                          <span className="ph-missing">Vacant</span>
                        )}
                      </td>
                      <td>
                        {(() => {
                          const totalIncumbents =
                            (position.currentEmployee ? 1 : 0) +
                            (position.previousHoldersCount || 0);
                          return (
                            <span
                              className={`ph-count-badge${totalIncumbents > 0 ? " has-history" : ""}`}
                              title={
                                totalIncumbents > 0
                                  ? `${totalIncumbents} total incumbent${totalIncumbents === 1 ? "" : "s"}`
                                  : "No incumbents recorded"
                              }
                            >
                              {totalIncumbents}
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        <span className={`ph-status ph-status-${position.positionStatus.toLowerCase()}`}>
                          {position.positionStatus}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {sortedPositions.length === 0 && (
                    <tr>
                      <td colSpan={8} className="ph-empty-cell">
                        <EmptyState
                          icon={BriefcaseBusiness}
                          title="No positions match your filters"
                          description={
                            summary.total === 0
                              ? "No plantilla positions were returned by the database."
                              : "Adjust the searches or filters to see more plantilla positions."
                          }
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

            </div>
          </div>
        )}

      </div>
    </>
  );
}
