import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  ArrowDown,
  ArrowUp,
  BriefcaseBusiness,
  ChevronRight,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import EmptyState from "../components/EmptyState";
import FilterDropdown from "../components/FilterDropdown";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import { getPositionHistory } from "../api/positionHistoryApi";
import { nextSortConfig } from "../utils/tableSort";

import "../styles/pages/PositionHistory.css";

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
      return position.previousHoldersCount ?? 0;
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

export default function PositionHistory() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const [draft, setDraft] = useState(filters);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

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
      else setRefreshing(true);
      setError(null);

      try {
        const result = await getPositionHistory(filters);
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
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
  }, [filters, refreshKey]);

  const summary = data?.summary || { total: 0 };
  const positions = useMemo(() => data?.positions || [], [data]);
  const filterOptions = data?.filters || { operatingUnits: [], employmentStatuses: [] };

  const sortedPositions = useMemo(() => {
    if (!sort.key) return positions;
    const factor = sort.direction === "asc" ? 1 : -1;
    return [...positions].sort((a, b) => comparePositions(a, b, sort.key) * factor);
  }, [positions, sort]);

  const hasActiveFilters = FILTER_KEYS.some((key) => filters[key]);

  const setFilter = (key, value) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };

  const clearFilters = () => {
    setDraft({ ...EMPTY_FILTERS });
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const handleSort = (key) => {
    setSort((previous) => nextSortConfig(previous, key));
  };

  const openPosition = (position) => {
    if (position.plantillaId === undefined || position.plantillaId === null) return;

    const query = searchParams.toString();
    const listUrl = `/position-history${query ? `?${query}` : ""}`;
    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, listUrl);
    } catch {
      // Storage is a convenience only; router state still carries the URL.
    }

    navigate(`/position-history/${position.plantillaId}${query ? `?${query}` : ""}`, {
      state: { listUrl },
    });
  };

  return (
    <>
      <Helmet>
        <title>Position Title History | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="ph-page">
        <header className="ph-header">
          <div className="ph-heading">
            <p className="ph-kicker">Plantilla Succession</p>
            <h1 className="ph-title">Position Title History</h1>
            <p className="ph-subtitle">
              Track the employees who occupied each plantilla position and review each
              item&apos;s recorded succession.
            </p>
          </div>

          <button
            type="button"
            className="ph-refresh"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading || refreshing}
            title="Reload the position history"
          >
            <RefreshCw size={14} className={loading || refreshing ? "ph-spin" : undefined} />
            Refresh
          </button>
        </header>

        <div className="ph-toolbar" role="search" aria-label="Search and filter positions">
          <label className="ph-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={draft.search}
              onChange={(event) => setFilter("search", event.target.value)}
              placeholder="Search position title, plantilla item number, or employee name"
              aria-label="Search by position title, plantilla item number, or employee name"
            />
          </label>

          <FilterDropdown
            label="Operating Unit"
            allLabel="All operating units"
            value={draft.operatingUnit}
            onChange={(value) => setFilter("operatingUnit", value)}
            options={filterOptions.operatingUnits}
          />

          <FilterDropdown
            label="Employment Status"
            allLabel="All statuses"
            value={draft.employmentStatus}
            onChange={(value) => setFilter("employmentStatus", value)}
            options={filterOptions.employmentStatuses}
          />

          <FilterDropdown
            label="Position Occupancy"
            allLabel="All positions"
            value={draft.occupancy}
            onChange={(value) => setFilter("occupancy", value)}
            options={OCCUPANCY_OPTIONS}
          />

        </div>

        <div className="ph-results-bar">
          <span>
            {loading
              ? "Loading positions…"
              : `${positions.length} of ${summary.total} ${
                  summary.total === 1 ? "position" : "positions"
                }`}
          </span>
          <span className="ph-results-right">
            <span className="ph-results-hint">
              Select a row to open its position history.
            </span>
            {hasActiveFilters && (
              <button type="button" className="ph-clear" onClick={clearFilters}>
                <X size={12} aria-hidden="true" />
                Reset filters
              </button>
            )}
          </span>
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
            <div className="ph-table-scroll">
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
                    <SortHeader label="Previous Holders" columnKey="previousCount" sort={sort} onSort={handleSort} />
                    <SortHeader label="Position Status" columnKey="status" sort={sort} onSort={handleSort} />
                    <th scope="col" className="ph-col-action"></th>
                  </tr>
                </thead>

                <tbody>
                  {sortedPositions.map((position, index) => (
                    <tr
                      key={position.plantillaId}
                      className="ph-row"
                      tabIndex={0}
                      onClick={() => openPosition(position)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openPosition(position);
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
                              state={{
                                returnTo: `/position-history${
                                  searchParams.toString() ? `?${searchParams}` : ""
                                }`,
                              }}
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
                        <span
                          className={`ph-count-badge${
                            position.previousHoldersCount + position.potentialHoldersCount > 0 ? " has-history" : ""
                          }`}
                          title={
                            position.previousHoldersCount + position.potentialHoldersCount > 0
                              ? `${position.previousHoldersCount + position.potentialHoldersCount} previous/potential holder${
                                  position.previousHoldersCount + position.potentialHoldersCount === 1 ? "" : "s"
                                }${
                                  position.potentialHoldersCount > 0
                                    ? ` (${position.potentialHoldersCount} potential)`
                                    : ""
                                }`
                              : "No previous holder is recorded in the service records on file"
                          }
                        >
                          {position.previousHoldersCount + position.potentialHoldersCount}
                        </span>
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
