import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Briefcase,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronRight,
  History,
  Info,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  X,
} from "lucide-react";

import EmptyState from "../components/EmptyState";
import FilterDropdown from "../components/FilterDropdown";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import {
  getAllEmployees,
  getOrganizationalUnitsOverview,
  getServiceRecordHistory,
} from "../api/employeeApi";
import { getArchivedEmployees } from "../api/recordStateApi";
import { formatDisplayDate } from "../utils/date";
import { nextSortConfig } from "../utils/tableSort";
import {
  POSITION_HISTORY_LIMITATION,
  RECOMMENDATION_DISCLAIMER,
  buildHistoryIndex,
  buildPositions,
  buildRecommendations,
  emptyHistory,
} from "../utils/positionHistory";

import "../styles/pages/PositionHistory.css";

const HISTORY_CONCURRENCY = 5;
const HISTORY_FLUSH_EVERY = 5;

const OCCUPANCY_OPTIONS = [
  { value: "occupied", label: "Occupied" },
  { value: "vacant", label: "Vacant" },
  { value: "with_history", label: "With History" },
  { value: "no_history", label: "No History" },
];

function matchesQuery(value, query) {
  const needle = String(query ?? "").trim().toLowerCase();
  if (!needle) return true;
  const haystack = String(value ?? "").toLowerCase();
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

function employeeName(entry) {
  return entry?.employeeName || "Unnamed employee";
}

function employeeIdLabel(entry) {
  return entry?.employeeId !== undefined && entry?.employeeId !== null
    ? `#${entry.employeeId}`
    : "Not recorded";
}

function sortableValue(position, key, history) {
  switch (key) {
    case "itemNumber":
      return position.itemNumber || "";
    case "positionTitle":
      return position.positionTitle || "";
    case "salaryGrade": {
      if (position.salaryGrade === null || position.salaryGrade === undefined || position.salaryGrade === "") {
        return null;
      }
      const value = Number(position.salaryGrade);
      return Number.isFinite(value) ? value : String(position.salaryGrade);
    }
    case "operatingUnit":
      return position.operatingUnit || "";
    case "currentEmployee":
      return position.currentHolder?.fullName || "";
    case "previousCount":
      return history?.previousCount ?? 0;
    case "status":
      return position.status || "";
    default:
      return position.positionTitle || "";
  }
}

function comparePositions(a, b, key, historyByKey) {
  const left = sortableValue(a, key, historyByKey.get(a.key));
  const right = sortableValue(b, key, historyByKey.get(b.key));

  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;

  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function SortHeader({ label, columnKey, sort, onSort, className = "" }) {
  const active = sort.key === columnKey;
  const direction = active ? sort.direction : null;

  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className={`ph-sort-header${active ? " is-active" : ""}`}
        onClick={() => onSort(columnKey)}
      >
        <span>{label}</span>
        {active && direction === "asc" ? (
          <ArrowUp size={12} aria-hidden="true" />
        ) : active ? (
          <ArrowDown size={12} aria-hidden="true" />
        ) : null}
      </button>
    </th>
  );
}

function HolderActions({ entry, returnTo = "/position-history" }) {
  if (entry?.employeeId === undefined || entry?.employeeId === null) {
    return null;
  }

  const profileState = { returnTo };
  const serviceRecordState = { ...profileState, tab: "history" };

  return (
    <div className="ph-holder-actions">
      <Link
        className="ph-text-link"
        to={`/employee/${entry.employeeId}`}
        state={profileState}
      >
        View Profile
        <ChevronRight size={13} aria-hidden="true" />
      </Link>
      <Link
        className="ph-text-link"
        to={`/employee/${entry.employeeId}`}
        state={serviceRecordState}
      >
        View Service Records
        <ChevronRight size={13} aria-hidden="true" />
      </Link>
    </div>
  );
}

function HolderCard({ entry }) {
  return (
    <article className="ph-holder-card">
      <div className="ph-holder-head">
        <div className="ph-holder-name-wrap">
          {entry.employeeId !== undefined && entry.employeeId !== null ? (
            <Link
              className="ph-holder-name"
              to={`/employee/${entry.employeeId}`}
              state={{ returnTo: "/position-history" }}
            >
              {employeeName(entry)}
            </Link>
          ) : (
            <span className="ph-holder-name">{employeeName(entry)}</span>
          )}
          <span className="ph-holder-id">Employee ID: {employeeIdLabel(entry)}</span>
        </div>

        <span
          className={`ph-confidence ph-confidence-${entry.confidence || "title"}`}
          title={
            entry.confidence === "probable"
              ? "This plantilla item shares its title with others; the match is supported by the employee's plantilla assignment or station."
              : entry.confidence === "confirmed"
                ? "Current holder, read from the plantilla assignment."
                : "Matched from the position title recorded in the service record."
          }
        >
          {entry.confidence === "probable"
            ? "Probable match"
            : entry.confidence === "confirmed"
              ? "Current assignment"
              : "Matched by title"}
        </span>
      </div>

      <dl className="ph-holder-grid">
        <div>
          <dt>Position Title</dt>
          <dd>{entry.positionTitle || "Not recorded"}</dd>
        </div>
        <div>
          <dt>Plantilla Item Number</dt>
          <dd>{entry.itemNumber || "Not recorded"}</dd>
        </div>
        <div>
          <dt>Place of Assignment</dt>
          <dd>{entry.placeOfAssignment || <span className="ph-missing">Not recorded</span>}</dd>
        </div>
        <div>
          <dt>Operating Unit</dt>
          <dd>{entry.operatingUnit || <span className="ph-missing">Not recorded</span>}</dd>
        </div>
        <div>
          <dt>Start Date</dt>
          <dd>
            {entry.startDate ? (
              formatDisplayDate(entry.startDate)
            ) : (
              <span className="ph-missing">Not recorded</span>
            )}
          </dd>
        </div>
        <div>
          <dt>{entry.isCurrent ? "Current Since" : "End Date"}</dt>
          <dd>
            {entry.isCurrent ? (
              entry.startDate ? (
                formatDisplayDate(entry.startDate)
              ) : (
                <span className="ph-missing">Not recorded</span>
              )
            ) : entry.endDate ? (
              <>
                {formatDisplayDate(entry.endDate)}
                {entry.endIsInferred && (
                  <span
                    className="ph-inferred"
                    title="Inferred from the next service record; this row has no stored end date."
                  >
                    inferred
                  </span>
                )}
              </>
            ) : (
              <span className="ph-missing">Not recorded</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Assignment Status</dt>
          <dd>{entry.status || <span className="ph-missing">Not recorded</span>}</dd>
        </div>
      </dl>

      <HolderActions entry={entry} />
    </article>
  );
}

function RecommendationCard({ recommendation }) {
  return (
    <article className={`ph-rec-card ph-rec-${recommendation.category}`}>
      <div className="ph-rec-head">
        <div className="ph-rec-person">
          <Link
            className="ph-rec-name"
            to={`/employee/${recommendation.employeeId}`}
            state={{ returnTo: "/position-history" }}
          >
            {recommendation.employeeName}
          </Link>
          <span className="ph-rec-id">Employee ID: #{recommendation.employeeId}</span>
        </div>
        <span className={`ph-rec-category ph-rec-category-${recommendation.category}`}>
          {recommendation.categoryShortLabel}
        </span>
      </div>

      <dl className="ph-rec-grid">
        <div>
          <dt>Previous Position</dt>
          <dd>{recommendation.previousPosition || "Not recorded"}</dd>
        </div>
        <div>
          <dt>Previous Operating Unit / Station</dt>
          <dd>{recommendation.previousOperatingUnit || "Not recorded"}</dd>
        </div>
        <div>
          <dt>Relevant Experience</dt>
          <dd>
            {recommendation.relevantExperience || (
              <span className="ph-missing">Not calculable</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Last Recorded Assignment</dt>
          <dd>
            {recommendation.lastAssignment
              ? [
                  recommendation.lastAssignment.designation,
                  recommendation.lastAssignment.station,
                  recommendation.lastAssignment.dateFromDisplay,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Not recorded"}
          </dd>
        </div>
      </dl>

      <p className="ph-rec-reason">{recommendation.reason}</p>
      <p className="ph-rec-basis">{recommendation.matchBasis}</p>

      <HolderActions entry={{ employeeId: recommendation.employeeId }} />
    </article>
  );
}

export default function PositionHistory() {
  const [positions, setPositions] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [recordsByEmployee, setRecordsByEmployee] = useState({});
  const [historyProgress, setHistoryProgress] = useState({
    done: 0,
    total: 0,
    failed: 0,
    running: false,
  });
  const [archiveLimited, setArchiveLimited] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [titleQuery, setTitleQuery] = useState("");
  const [itemQuery, setItemQuery] = useState("");
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [operatingUnit, setOperatingUnit] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [sort, setSort] = useState({ key: "positionTitle", direction: "asc" });

  const [selectedKey, setSelectedKey] = useState(null);
  const [previousOrder, setPreviousOrder] = useState("recent");

  // ── INITIAL DATA ──────────────────────────────────────────────────────────
  // Positions come from the organizational-units overview (it includes vacant
  // items); current holders come from the active employee list. Archived
  // employees are de-duplicated into the history pool so former holders can be
  // found, but they never count as current occupants.
  useEffect(() => {
    let cancelled = false;

    async function load() {
      await Promise.resolve();
      if (cancelled) return;

      setLoading(true);
      setError(null);

      try {
        const [unitsData, activeEmployees] = await Promise.all([
          getOrganizationalUnitsOverview(),
          getAllEmployees(),
        ]);
        if (cancelled) return;

        let archivedEmployees = [];
        try {
          archivedEmployees = await getArchivedEmployees();
        } catch {
          archivedEmployees = [];
          if (!cancelled) setArchiveLimited(true);
        }
        if (cancelled) return;

        const active = Array.isArray(activeEmployees) ? activeEmployees : [];
        const archived = Array.isArray(archivedEmployees) ? archivedEmployees : [];

        const byId = new Map();
        for (const employee of [...active, ...archived]) {
          if (employee?.employee_id !== undefined && employee?.employee_id !== null) {
            byId.set(String(employee.employee_id), employee);
          }
        }

        setPositions(
          buildPositions({
            units: Array.isArray(unitsData?.units) ? unitsData.units : [],
            employees: active,
          }),
        );
        setEmployees([...byId.values()]);
        setArchiveLimited(false);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  // ── SERVICE RECORD HISTORY ────────────────────────────────────────────────
  // The API is per-employee, so histories are read with a small concurrency
  // pool. Results are flushed in batches instead of once per response to keep
  // the derived history index from rebuilding hundreds of times.
  useEffect(() => {
    if (!employees.length) {
      setRecordsByEmployee({});
      setHistoryProgress({ done: 0, total: 0, failed: 0, running: false });
      return undefined;
    }

    let cancelled = false;
    const employeeIds = employees
      .map((employee) => employee?.employee_id)
      .filter((id) => id !== undefined && id !== null);
    const collected = {};
    let cursor = 0;
    let done = 0;
    let failed = 0;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecordsByEmployee({});
    setHistoryProgress({ done: 0, total: employeeIds.length, failed: 0, running: true });

    const flush = () => {
      if (cancelled) return;
      setRecordsByEmployee({ ...collected });
      setHistoryProgress({
        done,
        total: employeeIds.length,
        failed,
        running: done < employeeIds.length,
      });
    };

    async function worker() {
      while (!cancelled) {
        const index = cursor;
        cursor += 1;
        if (index >= employeeIds.length) return;

        const employeeId = employeeIds[index];
        try {
          const records = await getServiceRecordHistory(employeeId);
          if (cancelled) return;
          collected[String(employeeId)] = Array.isArray(records) ? records : [];
        } catch {
          if (cancelled) return;
          failed += 1;
        }

        done += 1;
        if (done % HISTORY_FLUSH_EVERY === 0 || done === employeeIds.length) {
          flush();
        }
      }
    }

    Promise.all(
      Array.from(
        { length: Math.min(HISTORY_CONCURRENCY, employeeIds.length) },
        () => worker(),
      ),
    ).then(() => {
      if (!cancelled) {
        setRecordsByEmployee({ ...collected });
        setHistoryProgress({
          done: employeeIds.length,
          total: employeeIds.length,
          failed,
          running: false,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [employees]);

  // ── DERIVED DATA ──────────────────────────────────────────────────────────
  const historyByKey = useMemo(
    () => buildHistoryIndex({ positions, employees, recordsByEmployee }),
    [positions, employees, recordsByEmployee],
  );

  const stats = useMemo(() => {
    let occupied = 0;
    let vacant = 0;
    let withHistory = 0;

    for (const position of positions) {
      if (position.status === "Occupied") occupied += 1;
      else vacant += 1;
      if ((historyByKey.get(position.key)?.previousCount || 0) > 0) withHistory += 1;
    }

    return {
      total: positions.length,
      occupied,
      vacant,
      withHistory,
    };
  }, [positions, historyByKey]);

  const unitOptions = useMemo(() => {
    const values = new Set();
    for (const position of positions) {
      if (position.operatingUnit) values.add(position.operatingUnit);
    }
    return [...values]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
      .map((value) => ({ value, label: value }));
  }, [positions]);

  const statusOptions = useMemo(() => {
    const values = new Set();
    for (const position of positions) {
      const status = position.currentHolder?.employmentStatusName;
      if (status) values.add(status);
    }
    return [...values]
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
      .map((value) => ({ value, label: value }));
  }, [positions]);

  const hasActiveFilters = Boolean(
    titleQuery ||
      itemQuery ||
      employeeQuery ||
      operatingUnit ||
      employmentStatus ||
      occupancy,
  );

  const filteredPositions = useMemo(
    () =>
      positions.filter((position) => {
        const history = historyByKey.get(position.key);

        if (!matchesQuery(position.positionTitle, titleQuery)) return false;
        if (!matchesQuery(position.itemNumber, itemQuery)) return false;
        if (!matchesQuery(position.currentHolder?.fullName, employeeQuery)) return false;
        if (operatingUnit && position.operatingUnit !== operatingUnit) return false;
        if (
          employmentStatus &&
          position.currentHolder?.employmentStatusName !== employmentStatus
        ) {
          return false;
        }

        if (occupancy === "occupied" && position.status !== "Occupied") return false;
        if (occupancy === "vacant" && position.status !== "Vacant") return false;
        if (occupancy === "with_history" && !(history?.previousCount > 0)) return false;
        if (occupancy === "no_history" && history?.previousCount > 0) return false;

        return true;
      }),
    [
      positions,
      historyByKey,
      titleQuery,
      itemQuery,
      employeeQuery,
      operatingUnit,
      employmentStatus,
      occupancy,
    ],
  );

  const sortedPositions = useMemo(() => {
    if (!sort.key) return filteredPositions;

    const factor = sort.direction === "asc" ? 1 : -1;
    return [...filteredPositions].sort(
      (a, b) => comparePositions(a, b, sort.key, historyByKey) * factor,
    );
  }, [filteredPositions, sort, historyByKey]);

  const selectedPosition = useMemo(
    () => positions.find((position) => position.key === selectedKey) || null,
    [positions, selectedKey],
  );

  const selectedHistory = useMemo(() => {
    if (!selectedPosition) return null;
    return historyByKey.get(selectedPosition.key) || emptyHistory(selectedPosition.key);
  }, [selectedPosition, historyByKey]);

  const recommendations = useMemo(() => {
    if (!selectedPosition) return [];
    return buildRecommendations({
      position: selectedPosition,
      employees,
      recordsByEmployee,
      positions,
    });
  }, [selectedPosition, employees, recordsByEmployee, positions]);

  // Escape closes the position drawer.
  useEffect(() => {
    if (!selectedPosition) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") setSelectedKey(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedPosition]);

  const openPosition = useCallback((key) => {
    setSelectedKey(key);
    setPreviousOrder("recent");
  }, []);

  const handleSort = (key) => {
    setSort((previous) => nextSortConfig(previous, key));
  };

  const clearFilters = () => {
    setTitleQuery("");
    setItemQuery("");
    setEmployeeQuery("");
    setOperatingUnit("");
    setEmploymentStatus("");
    setOccupancy("");
  };

  const orderedPreviousHolders = useMemo(() => {
    if (!selectedHistory) return [];
    if (previousOrder === "chronological") {
      // Oldest start first; records without a start date sink to the end.
      return [...selectedHistory.previousHolders].sort((a, b) => {
        const left = a.startDate ? Date.parse(a.startDate) : Infinity;
        const right = b.startDate ? Date.parse(b.startDate) : Infinity;
        return left - right;
      });
    }
    return selectedHistory.previousHolders;
  }, [selectedHistory, previousOrder]);

  const historyRunning = historyProgress.running;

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
              Track the employees who previously occupied each plantilla position and
              review service-history experience for future assignment.
            </p>
          </div>

          <button
            type="button"
            className="ph-refresh"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading || historyRunning}
            title="Reload positions, employees, and service records"
          >
            <RefreshCw size={14} className={loading || historyRunning ? "ph-spin" : undefined} />
            Refresh
          </button>
        </header>

        <div className="ph-metrics" aria-label="Position summary">
          <div className="ph-metric ph-metric-total">
            <span className="ph-metric-icon"><Briefcase size={19} /></span>
            <span className="ph-metric-copy">
              <span className="ph-metric-label">Total Positions</span>
              <span className="ph-metric-value">{stats.total}</span>
            </span>
          </div>
          <div className="ph-metric ph-metric-occupied">
            <span className="ph-metric-icon"><UserCheck size={19} /></span>
            <span className="ph-metric-copy">
              <span className="ph-metric-label">Occupied Positions</span>
              <span className="ph-metric-value">{stats.occupied}</span>
            </span>
          </div>
          <div className="ph-metric ph-metric-vacant">
            <span className="ph-metric-icon"><UserX size={19} /></span>
            <span className="ph-metric-copy">
              <span className="ph-metric-label">Vacant Positions</span>
              <span className="ph-metric-value">{stats.vacant}</span>
            </span>
          </div>
          <div className="ph-metric ph-metric-history">
            <span className="ph-metric-icon"><History size={19} /></span>
            <span className="ph-metric-copy">
              <span className="ph-metric-label">With Historical Records</span>
              <span className="ph-metric-value">{stats.withHistory}</span>
            </span>
          </div>
        </div>

        <div className="ph-note">
          <Info size={15} aria-hidden="true" />
          <p>
            <strong>How history is built.</strong> {POSITION_HISTORY_LIMITATION}
            {archiveLimited
              ? " Archived employee records could not be loaded, so only active employees are included."
              : ""}
          </p>
        </div>

        {historyProgress.total > 0 && (
          <div
            className={`ph-progress${historyProgress.failed > 0 ? " ph-progress-warning" : ""}`}
            role="status"
            aria-live="polite"
          >
            {historyRunning ? (
              <>
                <Loader2 size={14} className="ph-spin" aria-hidden="true" />
                Reading service records… {historyProgress.done} of {historyProgress.total}
              </>
            ) : (
              <>
                <AlertTriangle size={14} aria-hidden="true" />
                Service history loaded for {historyProgress.done - historyProgress.failed} of{" "}
                {historyProgress.total} employees
                {historyProgress.failed > 0
                  ? ` · ${historyProgress.failed} could not be loaded`
                  : ""}
              </>
            )}
          </div>
        )}

        <div className="ph-filters">
          <label className="ph-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={titleQuery}
              onChange={(event) => setTitleQuery(event.target.value)}
              placeholder="Search position title"
              aria-label="Search by position title"
            />
          </label>

          <label className="ph-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={itemQuery}
              onChange={(event) => setItemQuery(event.target.value)}
              placeholder="Search plantilla item number"
              aria-label="Search by plantilla item number"
            />
          </label>

          <label className="ph-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={employeeQuery}
              onChange={(event) => setEmployeeQuery(event.target.value)}
              placeholder="Search employee name"
              aria-label="Search by employee name"
            />
          </label>

          <FilterDropdown
            label="Operating Unit"
            allLabel="All operating units"
            value={operatingUnit}
            onChange={setOperatingUnit}
            options={unitOptions}
          />

          <FilterDropdown
            label="Employment Status"
            allLabel="All statuses"
            value={employmentStatus}
            onChange={setEmploymentStatus}
            options={statusOptions}
          />

          <FilterDropdown
            label="Position Occupancy"
            allLabel="All positions"
            value={occupancy}
            onChange={setOccupancy}
            options={OCCUPANCY_OPTIONS}
          />

          {hasActiveFilters && (
            <button type="button" className="ph-clear" onClick={clearFilters}>
              <X size={13} aria-hidden="true" />
              Reset
            </button>
          )}
        </div>

        <div className="ph-results-bar">
          <span>
            {loading
              ? "Loading positions…"
              : `${sortedPositions.length} of ${positions.length} ${
                  positions.length === 1 ? "position" : "positions"
                }`}
          </span>
          <span className="ph-results-hint">
            Select <strong>View History</strong> to see holders and recommendations.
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
                  <col className="ph-col-action" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="ph-col-no">No.</th>
                    <SortHeader
                      label="Plantilla Item Number"
                      columnKey="itemNumber"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortHeader
                      label="Position Title"
                      columnKey="positionTitle"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortHeader
                      label="Salary Grade"
                      columnKey="salaryGrade"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortHeader
                      label="Operating Unit"
                      columnKey="operatingUnit"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortHeader
                      label="Current Employee"
                      columnKey="currentEmployee"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortHeader
                      label="Previous Holders"
                      columnKey="previousCount"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortHeader
                      label="Position Status"
                      columnKey="status"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <th scope="col" className="ph-col-action"></th>
                  </tr>
                </thead>

                <tbody>
                  {sortedPositions.map((position, index) => {
                    const history = historyByKey.get(position.key);
                    const previousCount = history?.previousCount ?? 0;

                    return (
                      <tr key={position.key}>
                        <td className="ph-col-no">{index + 1}</td>
                        <td className="ph-item-number">
                          {position.itemNumber || <span className="ph-missing">Not available</span>}
                        </td>
                        <td className="ph-position-title">{position.positionTitle}</td>
                        <td>
                          {position.salaryGrade !== null &&
                          position.salaryGrade !== undefined &&
                          position.salaryGrade !== "" ? (
                            position.salaryGrade
                          ) : (
                            <span className="ph-missing" title="Salary grade is not available for this plantilla item from the existing API.">
                              Not available
                            </span>
                          )}
                        </td>
                        <td>{position.operatingUnit || <span className="ph-missing">Not recorded</span>}</td>
                        <td>
                          {position.currentHolder ? (
                            position.currentHolder.employeeId !== undefined &&
                            position.currentHolder.employeeId !== null ? (
                              <Link
                                className="ph-person-link"
                                to={`/employee/${position.currentHolder.employeeId}`}
                                state={{ returnTo: "/position-history" }}
                              >
                                {position.currentHolder.fullName}
                              </Link>
                            ) : (
                              position.currentHolder.fullName
                            )
                          ) : (
                            <span className="ph-missing">Vacant</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`ph-count-badge${previousCount > 0 ? " has-history" : ""}`}
                            title={
                              previousCount > 0
                                ? `${previousCount} previous holder${previousCount === 1 ? "" : "s"}`
                                : "No previous holder established"
                            }
                          >
                            {previousCount}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`ph-status ph-status-${position.status.toLowerCase()}`}
                          >
                            {position.status}
                          </span>
                        </td>
                        <td className="ph-action-cell">
                          <button
                            type="button"
                            className="ph-view-btn"
                            onClick={() => openPosition(position.key)}
                          >
                            View History
                            <ChevronRight size={13} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {sortedPositions.length === 0 && (
                    <tr>
                      <td colSpan={9} className="ph-empty-cell">
                        <EmptyState
                          icon={BriefcaseBusiness}
                          title="No positions match your filters"
                          description={
                            positions.length === 0
                              ? "No plantilla positions were returned by the existing API."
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

      {selectedPosition && selectedHistory && (
        <div
          className="ph-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedKey(null);
          }}
        >
          <aside
            className="ph-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ph-drawer-title"
          >
            <header className="ph-drawer-head">
              <div className="ph-drawer-heading">
                <p className="ph-drawer-kicker">
                  <Building2 size={13} aria-hidden="true" />
                  Position Title History
                </p>
                <h2 id="ph-drawer-title">{selectedPosition.positionTitle}</h2>
                <p className="ph-drawer-sub">
                  {selectedPosition.itemNumber || "Plantilla item number not available"}
                  {selectedPosition.operatingUnit
                    ? ` · ${selectedPosition.operatingUnit}`
                    : ""}
                </p>
                <div className="ph-drawer-badges">
                  <span
                    className={`ph-status ph-status-${selectedPosition.status.toLowerCase()}`}
                  >
                    {selectedPosition.status}
                  </span>
                  {selectedPosition.salaryGrade !== null &&
                    selectedPosition.salaryGrade !== undefined &&
                    selectedPosition.salaryGrade !== "" && (
                      <span className="ph-meta-badge">
                        Salary Grade {selectedPosition.salaryGrade}
                      </span>
                    )}
                  {selectedPosition.levelName && (
                    <span className="ph-meta-badge">{selectedPosition.levelName}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="ph-drawer-close"
                onClick={() => setSelectedKey(null)}
                aria-label="Close position history"
              >
                <X size={18} />
              </button>
            </header>

            <div className="ph-drawer-body">
              {/* CURRENT HOLDER */}
              <section className="ph-section" aria-labelledby="ph-current-heading">
                <div className="ph-section-head">
                  <h3 id="ph-current-heading">Current Holder</h3>
                  <span className="ph-section-meta">
                    {selectedHistory.currentHolder ? "Currently assigned" : "Position vacant"}
                  </span>
                </div>

                {selectedHistory.currentHolder ? (
                  <HolderCard entry={selectedHistory.currentHolder} />
                ) : (
                  <EmptyState
                    icon={UserX}
                    compact
                    title="No current holder"
                    description="The plantilla item is vacant in the current plantilla records."
                  />
                )}
              </section>

              {/* PREVIOUS HOLDERS */}
              <section className="ph-section" aria-labelledby="ph-previous-heading">
                <div className="ph-section-head">
                  <h3 id="ph-previous-heading">Previous Holders</h3>
                  <div className="ph-section-tools">
                    <span className="ph-section-meta">
                      {selectedHistory.previousCount}{" "}
                      {selectedHistory.previousCount === 1 ? "record" : "records"}
                    </span>
                    <button
                      type="button"
                      className="ph-order-btn"
                      onClick={() =>
                        setPreviousOrder((current) =>
                          current === "recent" ? "chronological" : "recent",
                        )
                      }
                      aria-label={`Sort previous holders: ${
                        previousOrder === "recent" ? "most recent first" : "chronological"
                      }. Click to switch.`}
                    >
                      {previousOrder === "recent" ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                      {previousOrder === "recent" ? "Most recent first" : "Chronological"}
                    </button>
                  </div>
                </div>

                {orderedPreviousHolders.length > 0 ? (
                  <ol className="ph-timeline">
                    {orderedPreviousHolders.map((entry, index) => (
                      <li
                        key={`${entry.employeeId ?? "unknown"}-${entry.startDate ?? index}`}
                        className="ph-timeline-item"
                      >
                        <span className="ph-timeline-dot" aria-hidden="true">
                          <History size={13} />
                        </span>
                        <HolderCard entry={entry} />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <EmptyState
                    icon={History}
                    compact
                    title="No previous holders established"
                    description="The available service records do not identify an earlier employee for this plantilla item."
                  />
                )}
              </section>

              {/* VACANT PERIODS */}
              {selectedHistory.vacantPeriods.length > 0 && (
                <section className="ph-section" aria-labelledby="ph-vacant-heading">
                  <div className="ph-section-head">
                    <h3 id="ph-vacant-heading">Vacant Periods</h3>
                    <span className="ph-section-meta">
                      Established from recorded assignment dates
                    </span>
                  </div>

                  <ul className="ph-vacancy-list">
                    {selectedHistory.vacantPeriods.map((period) => (
                      <li key={`${period.from}-${period.to}`} className="ph-vacancy-item">
                        <span className="ph-vacancy-icon" aria-hidden="true">
                          <CalendarDays size={15} />
                        </span>
                        <div>
                          <p className="ph-vacancy-range">
                            {formatDisplayDate(period.from)} — {formatDisplayDate(period.to)}
                          </p>
                          <p className="ph-vacancy-detail">
                            {period.days} day{period.days === 1 ? "" : "s"}
                            {period.ongoing ? " · currently vacant" : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* HISTORY NOTES */}
              {selectedHistory.incomplete.length > 0 && (
                <section className="ph-section ph-incomplete" aria-labelledby="ph-notes-heading">
                  <div className="ph-section-head">
                    <h3 id="ph-notes-heading">History Notes</h3>
                  </div>
                  <ul>
                    {selectedHistory.incomplete.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </section>
              )}

              {/* RECOMMENDATIONS */}
              <section className="ph-section" aria-labelledby="ph-recommend-heading">
                <div className="ph-section-head">
                  <h3 id="ph-recommend-heading">
                    Recommended Employees for This Position
                  </h3>
                  <span className="ph-section-meta">
                    {recommendations.length}{" "}
                    {recommendations.length === 1 ? "employee" : "employees"}
                  </span>
                </div>

                <p className="ph-disclaimer">
                  <Info size={14} aria-hidden="true" />
                  {RECOMMENDATION_DISCLAIMER}
                </p>

                {recommendations.length > 0 ? (
                  <div className="ph-rec-list">
                    {recommendations.map((recommendation) => (
                      <RecommendationCard
                        key={recommendation.employeeId}
                        recommendation={recommendation}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={UserCheck}
                    compact
                    title="No matching employees found"
                    description="No sampled service record has an exact, equivalent, or related designation for this position."
                  />
                )}
              </section>

              <p className="ph-drawer-footnote">
                History reflects the service records available for active and archived
                employees at the time this page was loaded.
              </p>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
