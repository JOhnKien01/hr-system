import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  ArrowDown,
  ArrowUp,
  BriefcaseBusiness,
  Eye,
  History,
  Pencil,
} from "lucide-react";

import EmptyState from "../components/EmptyState";
import SearchBar from "../components/SearchBar";
import FilterDropdown from "../components/FilterDropdown";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import PositionDetailsDrawer from "../components/position-history/PositionDetailsDrawer";
import PositionEditDrawer from "../components/position-history/PositionEditDrawer";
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

export default function PositionHistory({
  embedded = false,
  editable = false,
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
  const [selected, setSelected] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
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
  }, [filters, refreshKey]);

  const summary = data?.summary || { total: 0 };
  const positions = useMemo(() => data?.positions || [], [data]);
  const filterOptions = data?.filters || { operatingUnits: [], employmentStatuses: [] };

  const sortedPositions = useMemo(() => {
    if (!sort.key) return positions;
    const factor = sort.direction === "asc" ? 1 : -1;
    return [...positions].sort((a, b) => comparePositions(a, b, sort.key) * factor);
  }, [positions, sort]);

  const PAGE_SIZE = 10;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const tableScrollRef = useRef(null);
  const loadMoreSentinelRef = useRef(null);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setLoadingMore(false);
  }, [filters, sort.key, sort.direction, data]);

  useEffect(() => {
    setVisibleCount((count) =>
      Math.min(Math.max(PAGE_SIZE, count), Math.max(PAGE_SIZE, sortedPositions.length || PAGE_SIZE)),
    );
  }, [sortedPositions.length]);

  const visiblePositions = useMemo(
    () => sortedPositions.slice(0, Math.min(visibleCount, sortedPositions.length)),
    [sortedPositions, visibleCount],
  );

  const loadMorePositions = useCallback(() => {
    if (loadingMore) return;
    setVisibleCount((count) => {
      if (count >= sortedPositions.length) return count;
      setLoadingMore(true);
      return Math.min(count + PAGE_SIZE, sortedPositions.length);
    });
  }, [loadingMore, sortedPositions.length]);

  useEffect(() => {
    if (!loadingMore) return;
    const id = window.requestAnimationFrame(() => setLoadingMore(false));
    return () => window.cancelAnimationFrame(id);
  }, [loadingMore, visibleCount]);

  useEffect(() => {
    loadingMoreRef.current = false;
  }, [visiblePositions.length]);

  useEffect(() => {
    if (visiblePositions.length >= sortedPositions.length || loading) return;
    const root = tableScrollRef.current;
    const target = loadMoreSentinelRef.current;
    if (!root || !target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loadingMoreRef.current) {
          loadingMoreRef.current = true;
          loadMorePositions();
        }
      },
      { root, rootMargin: "0px 0px 120px 0px", threshold: 0 },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [visiblePositions.length, sortedPositions.length, loadMorePositions, loading]);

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

  const openDetails = (position) => {
    if (position.plantillaId === undefined || position.plantillaId === null) return;
    setSelected(position);
  };

  const openEdit = (position) => {
    if (!editable || position.plantillaId === undefined || position.plantillaId === null) return;
    setEditTarget(position);
  };

  const handlePositionSaved = () => {
    setSelected(null);
    setRefreshKey((previous) => previous + 1);
  };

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
                className={`employees-filters-btn${advancedOpen ? " active" : ""}`}
                onClick={() => setAdvancedOpen((previous) => !previous)}
                aria-expanded={advancedOpen}
                aria-haspopup="dialog"
              >
                <span>Filters</span>
                {activeFilterList.length > 0 && (
                  <span className="employees-filters-count">{activeFilterList.length}</span>
                )}
              </button>
            </div>

            {activeFilterList.length > 0 && (
              <button type="button" className="employees-clear-all" onClick={clearFilters}>
                Clear all ({activeFilterList.length})
              </button>
            )}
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

              <div className="employees-advanced-body">
                {[
                  {
                    key: "operatingUnit",
                    label: "Operating Unit",
                    allLabel: "All operating units",
                    value: draft.operatingUnit,
                    onChange: (value) => setFilter("operatingUnit", value),
                    options: filterOptions.operatingUnits,
                  },
                  {
                    key: "employmentStatus",
                    label: "Employment Status",
                    allLabel: "All statuses",
                    value: draft.employmentStatus,
                    onChange: (value) => setFilter("employmentStatus", value),
                    options: filterOptions.employmentStatuses,
                  },
                  {
                    key: "occupancy",
                    label: "Position Occupancy",
                    allLabel: "All positions",
                    value: draft.occupancy,
                    onChange: (value) => setFilter("occupancy", value),
                    options: OCCUPANCY_OPTIONS,
                  },
                ].map((filter) => (
                  <div className="employees-advanced-group" key={filter.key}>
                    <div className="employees-advanced-group-title">{filter.label}</div>
                    <div className="employees-advanced-options">
                      <FilterDropdown
                        label={filter.label}
                        allLabel={filter.allLabel}
                        value={filter.value}
                        onChange={filter.onChange}
                        options={filter.options}
                      />
                    </div>
                  </div>
                ))}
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
                  <col className="ph-col-actions" />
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
                    <th scope="col" className="ph-col-actions">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {visiblePositions.map((position, index) => (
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
                      <td>
                        <div className="ph-row-actions">
                          <button
                            type="button"
                            className="ph-action-btn"
                            aria-label={`View details for ${position.positionTitle}`}
                            title="View Details"
                            onClick={(event) => {
                              event.stopPropagation();
                              openDetails(position);
                            }}
                          >
                            <Eye size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="ph-action-btn"
                            aria-label={`View history for ${position.positionTitle}`}
                            title="View Position History"
                            onClick={(event) => {
                              event.stopPropagation();
                              openFullHistory(position);
                            }}
                          >
                            <History size={15} aria-hidden="true" />
                          </button>
                          {editable && (
                            <button
                              type="button"
                              className="ph-action-btn"
                              aria-label={`Edit ${position.positionTitle}`}
                              title="Edit Position"
                              onClick={(event) => {
                                event.stopPropagation();
                                openEdit(position);
                              }}
                            >
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {sortedPositions.length === 0 && (
                    <tr>
                      <td colSpan={9} className="ph-empty-cell">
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

              {visiblePositions.length < sortedPositions.length && !loading && (
                <div ref={loadMoreSentinelRef} className="employees-load-more" aria-live="polite">
                  {loadingMore ? (
                    <>
                      <span className="employees-load-more-spinner" aria-hidden="true"></span>
                      <span>Loading more positions...</span>
                    </>
                  ) : (
                    <span className="employees-load-more-sentinel" aria-hidden="true"></span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {selected && (
          <PositionDetailsDrawer position={selected} onClose={() => setSelected(null)} />
        )}

        {editTarget && (
          <PositionEditDrawer
            position={editTarget}
            onClose={() => setEditTarget(null)}
            onSaved={handlePositionSaved}
          />
        )}
      </div>
    </>
  );
}
