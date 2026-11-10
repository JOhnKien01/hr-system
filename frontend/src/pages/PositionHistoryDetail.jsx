import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  CalendarDays,
  ChevronRight,
  History,
  RefreshCw,
  UserCheck,
  UserX,
} from "lucide-react";

import EmptyState from "../components/EmptyState";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import { getPositionHistoryDetail } from "../api/positionHistoryApi";
import { formatDisplayDate } from "../utils/date";

import "../styles/pages/PositionHistory.css";

const HISTORY_STORAGE_KEY = "positionHistory:listUrl";

function formatSalary(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  return `₱${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function holderDateLabel(value) {
  return value ? formatDisplayDate(value) : "Not recorded";
}

function HolderBadge({ holder }) {
  if (holder.isCurrent) {
    return <span className="ph-holder-label ph-holder-label-current">Current Holder</span>;
  }
  if (holder.confidence === "confirmed") {
    return <span className="ph-holder-label ph-holder-label-previous">Previous Holder</span>;
  }
  return <span className="ph-holder-label ph-holder-label-potential">Potential Holder</span>;
}

function HolderCard({ holder, returnTo }) {
  const salary = formatSalary(holder.salary);

  return (
    <article
      className={`ph-holder-card ph-detail-card${holder.isCurrent ? " is-current" : ""}`}
    >
      <div className="ph-holder-head">
        <div className="ph-holder-name-wrap">
          <span className="ph-holder-name">{holder.employeeName || "Unnamed employee"}</span>
          <span className="ph-holder-id">Employee ID: #{holder.personnelId}</span>
        </div>

        <div className="ph-holder-tags">
          <HolderBadge holder={holder} />
          {holder.archived && (
            <span className="ph-meta-badge" title="This employee record is archived.">
              Archived record
            </span>
          )}
        </div>
      </div>

      <div className="ph-card-sections">
        <section className="ph-card-section">
          <h3 className="ph-card-section-title">Appointment Information</h3>
          <dl className="ph-card-fields">
            <div className="ph-field">
              <dt>Designation</dt>
              <dd>{holder.designation || <span className="ph-missing">Not recorded</span>}</dd>
            </div>
            <div className="ph-field">
              <dt>Employment Status</dt>
              <dd>
                {holder.employmentStatus || <span className="ph-missing">Not recorded</span>}
              </dd>
            </div>
            <div className="ph-field">
              <dt>Appointment Type</dt>
              <dd>
                {holder.appointmentType || <span className="ph-missing">Not recorded</span>}
              </dd>
            </div>
          </dl>
        </section>

        <section className="ph-card-section">
          <h3 className="ph-card-section-title">Service Information</h3>
          <dl className="ph-card-fields">
            <div className="ph-field">
              <dt>{holder.isCurrent ? "Assigned" : "From"}</dt>
              <dd>{holderDateLabel(holder.inclusiveFrom)}</dd>
            </div>
            <div className="ph-field">
              <dt>To</dt>
              <dd>
                {holder.isCurrent
                  ? "Present"
                  : holder.inclusiveTo
                    ? formatDisplayDate(holder.inclusiveTo)
                    : <span className="ph-missing">Not recorded</span>}
              </dd>
            </div>
            <div className="ph-field">
              <dt>Salary</dt>
              <dd>{salary || <span className="ph-missing">Not recorded</span>}</dd>
            </div>
            {!holder.isCurrent && (
              <div className="ph-field">
                <dt>Separation</dt>
                <dd>
                  {holder.separationDate ? (
                    formatDisplayDate(holder.separationDate)
                  ) : (
                    <span className="ph-missing">Date not recorded</span>
                  )}
                  {holder.separationCause && (
                    <span className="ph-field-sub">{holder.separationCause}</span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {holder.periods?.length > 1 && (
        <details className="ph-periods">
          <summary>
            All recorded periods for this position ({holder.periods.length})
          </summary>
          <ul>
            {holder.periods.map((period, index) => (
              <li key={`${period.from || "unknown"}-${index}`}>
                <span>
                  {period.from ? formatDisplayDate(period.from) : "Date not recorded"} —{" "}
                  {period.to ? formatDisplayDate(period.to) : "Present"}
                  {period.endIsInferred && <em className="ph-inferred">inferred</em>}
                </span>
                <span className="ph-period-meta">
                  {[period.designation, period.employmentStatus, formatSalary(period.salary)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="ph-holder-basis">{holder.matchBasis}</p>

      <div className="ph-holder-actions">
        <Link
          className="ph-text-link"
          to={`/employee/${holder.personnelId}`}
          state={{ tab: "history", returnTo }}
        >
          View Service Records
          <ChevronRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export default function PositionHistoryDetail() {
  const { plantillaId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [order, setOrder] = useState("recent");

  // The detail URL carries the listing's query string, so a fresh load (or a
  // direct link) can still return to the exact filtered listing.
  const listUrl = useMemo(() => {
    if (location.state?.listUrl) return location.state.listUrl;
    try {
      const stored = sessionStorage.getItem(HISTORY_STORAGE_KEY);
      if (stored) return stored;
    } catch {
      // Ignore storage failures — the query string below is enough.
    }
    return `/position-history${location.search || ""}`;
  }, [location.state, location.search]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const result = await getPositionHistoryDetail(plantillaId);
        if (!cancelled) setData(result);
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
  }, [plantillaId, refreshKey]);

  const holders = useMemo(() => data?.holders || [], [data]);

  const orderedHolders = useMemo(() => {
    const copy = [...holders];
    copy.sort((a, b) => {
      const left = a.inclusiveFrom || "";
      const right = b.inclusiveFrom || "";
      if (!left && !right) {
        return String(a.employeeName || "").localeCompare(String(b.employeeName || ""));
      }
      if (!left) return 1;
      if (!right) return -1;
      return order === "recent" ? right.localeCompare(left) : left.localeCompare(right);
    });
    return copy;
  }, [holders, order]);

  const counts = data?.counts || {
    totalHolders: 0,
    currentHolders: 0,
    previousHolders: 0,
    potentialHolders: 0,
  };
  const position = data?.position;
  // One string child: react-helmet-async flattens a single value reliably, while
  // a multi-child <title> (expression + literal text) ends up as an empty tab title.
  const pageTitle = `${
    position ? `${position.positionTitle} — Position History` : "Position History"
  } | DOTr Human Resource Information System`;

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
      </Helmet>

      <div className="ph-page ph-detail-page">
        {loading ? (
          <PageLoader message="Loading position history..." />
        ) : error ? (
          <>
            <button
              type="button"
              className="ph-back"
              onClick={() => navigate(listUrl)}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Back to Position Title History
            </button>
            <LoadStateMessage
              variant="error"
              title="Couldn't load this position history"
              detail={error}
            />
          </>
        ) : position ? (
          <>
            <div className="ph-detail-nav">
              <button type="button" className="ph-back" onClick={() => navigate(listUrl)}>
                <ArrowLeft size={14} aria-hidden="true" />
                Back to Position Title History
              </button>

              <button
                type="button"
                className="ph-refresh ph-detail-refresh"
                onClick={() => setRefreshKey((key) => key + 1)}
                disabled={loading}
              >
                <RefreshCw size={14} aria-hidden="true" />
                Refresh
              </button>
            </div>

            <header className="ph-detail-head">
              <p className="ph-kicker">
                <Building2 size={13} aria-hidden="true" />
                Position Title History
              </p>

              <div className="ph-detail-title-row">
                <h1 className="ph-title">{position.positionTitle}</h1>
                <span
                  className={`ph-status ph-status-${position.positionStatus.toLowerCase()}`}
                >
                  {position.positionStatus}
                </span>
              </div>

              <div className="ph-detail-sub">
                <span className="ph-detail-item">{position.itemNumber}</span>
                {position.operatingUnit && (
                  <span className="ph-detail-unit">{position.operatingUnit}</span>
                )}
              </div>
            </header>

            <section className="ph-summary" aria-label="Position summary">
              <div className="ph-summary-block">
                <h2 className="ph-summary-title">Position Information</h2>
                <dl className="ph-summary-grid">
                  <div className="ph-summary-cell">
                    <dt>Plantilla Item Number</dt>
                    <dd>{position.itemNumber}</dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Position Title</dt>
                    <dd>{position.positionTitle}</dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Salary Grade</dt>
                    <dd>
                      {position.salaryGrade !== null && position.salaryGrade !== undefined
                        ? position.salaryGrade
                        : <span className="ph-missing">Not recorded</span>}
                    </dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Operating Unit</dt>
                    <dd>
                      {position.operatingUnit || (
                        <span className="ph-missing">Not recorded</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="ph-summary-block ph-summary-occupancy">
                <h2 className="ph-summary-title">Current Occupancy Information</h2>
                <dl
                  className={`ph-summary-grid ${
                    position.currentEmployee ? "" : "ph-summary-grid-2"
                  }`}
                >
                  <div className="ph-summary-cell">
                    <dt>Current Employee</dt>
                    <dd>
                      {position.currentEmployee ? (
                        <>
                          <Link
                            className="ph-person-link"
                            to={`/employee/${position.currentEmployee.personnelId}`}
                            state={{ returnTo: listUrl }}
                          >
                            {position.currentEmployee.fullName}
                          </Link>
                          <span className="ph-summary-id">
                            Employee ID #{position.currentEmployee.personnelId}
                          </span>
                        </>
                      ) : (
                        <span className="ph-missing">No current occupant</span>
                      )}
                    </dd>
                  </div>
                  <div className="ph-summary-cell">
                    <dt>Position Status</dt>
                    <dd>{position.positionStatus}</dd>
                  </div>
                  {position.currentEmployee && (
                    <>
                      <div className="ph-summary-cell">
                        <dt>Assignment Status</dt>
                        <dd>{position.assignmentStatus || <span className="ph-missing">Not recorded</span>}</dd>
                      </div>
                      <div className="ph-summary-cell">
                        <dt>Date Assigned to Position</dt>
                        <dd>
                          {position.dateAssigned
                            ? formatDisplayDate(position.dateAssigned)
                            : <span className="ph-missing">Not recorded</span>}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
              </div>
            </section>

            <section className="ph-history" aria-labelledby="ph-history-heading">
              <div className="ph-section-head ph-history-head">
                <div className="ph-history-heading">
                  <h2 id="ph-history-heading">Personnel History</h2>
                  <ul className="ph-history-counts">
                    <li>
                      <span className="ph-history-count-value">{counts.totalHolders}</span>
                      <span className="ph-history-count-label">
                        {counts.totalHolders === 1 ? "holder" : "holders"}
                      </span>
                    </li>
                    <li>
                      <span className="ph-history-count-value">{counts.currentHolders}</span>
                      <span className="ph-history-count-label">current</span>
                    </li>
                    <li>
                      <span className="ph-history-count-value">{counts.previousHolders}</span>
                      <span className="ph-history-count-label">previous</span>
                    </li>
                    {counts.potentialHolders > 0 && (
                      <li>
                        <span className="ph-history-count-value">{counts.potentialHolders}</span>
                        <span className="ph-history-count-label">potential</span>
                      </li>
                    )}
                  </ul>
                </div>

                <button
                  type="button"
                  className="ph-order-btn"
                  onClick={() =>
                    setOrder((current) => (current === "recent" ? "oldest" : "recent"))
                  }
                  aria-label={`Sort personnel history: ${
                    order === "recent" ? "most recent first" : "oldest first"
                  }. Click to switch.`}
                >
                  {order === "recent" ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                  {order === "recent" ? "Most recent first" : "Oldest first"}
                </button>
              </div>

              {!position.currentEmployee && (
                <div className="ph-vacancy-banner">
                  <UserX size={16} aria-hidden="true" />
                  <div>
                    <p className="ph-vacancy-title">This position is currently vacant.</p>
                    <p className="ph-vacancy-detail">
                      Previous holders are listed below from the service records on file.
                    </p>
                  </div>
                </div>
              )}

              {orderedHolders.length > 0 ? (
                <ol className="ph-timeline">
                  {orderedHolders.map((holder) => (
                    <li
                      key={`${holder.personnelId}-${holder.inclusiveFrom || "unknown"}`}
                      className="ph-timeline-item"
                    >
                      <span
                        className={`ph-timeline-dot${holder.isCurrent ? " is-current" : ""}`}
                        aria-hidden="true"
                      >
                        {holder.isCurrent ? <UserCheck size={13} /> : <History size={13} />}
                      </span>
                      <HolderCard holder={holder} returnTo={listUrl} />
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  icon={CalendarDays}
                  title="No personnel history recorded"
                  description="The service records on file do not identify a current or previous holder for this plantilla item."
                />
              )}
            </section>

          </>
        ) : null}
      </div>
    </>
  );
}
