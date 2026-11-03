import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
  DatabaseBackup,
  RefreshCw,
  Search,
  Server,
  UserPlus,
  UserCog,
  UserMinus,
  LogIn,
  KeyRound,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  FileSignature,
  Trash2,
  ScrollText,
  ArrowDown,
} from "lucide-react";

import HistoryTabs from "../components/HistoryTabs";
import FilterDropdown from "../components/FilterDropdown";
import HistoryCleanupDialog from "../components/HistoryCleanupDialog";
import LoadStateMessage from "../components/LoadStateMessage";
import PageLoader from "../components/PageLoader";
import ExportPreviewModal from "../components/ExportPreviewModal";
import { getActivityLogs, purgeHistory } from "../api/historyApi";
import {
  buildRecordListRows,
  exportRecordListPDF,
} from "../utils/recordListExport";
import { buildHistoryLogColumns } from "../utils/historyLogColumns";
import { showError, showInfo, showSuccess } from "../utils/toast";
import "../styles/pages/History.css";

const PAGE_SIZE = 10;

const CATEGORY_LABELS = {
  official: "Official",
  contract: "Contract of Service",
};

const SEVERITY_LABELS = {
  info: "Informational",
  success: "Successful",
  warning: "Warning",
  error: "Error",
};

// ── Event timestamps ───────────────────────────────────────────────────────
// Every history row carries the DB's own created_at instant (UTC, ISO "…Z").
// The page renders that instant in Philippine local time — via timeZone
// options only, never manual offset math — and NEVER falls back to "now":
// a missing/unparseable timestamp renders "Date unavailable" instead.

const DISPLAY_TIME_ZONE = "Asia/Manila";

const EVENT_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "long",
  day: "numeric",
});

// "04:56 AM" — 12-hour, Philippine local time.
const EVENT_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: DISPLAY_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

// "2026-10-17" — day key in Philippine time, for Today/Yesterday grouping.
const DAY_KEY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// "2026-08-04 09:15:00" (or ISO) → "2026-08-04T09:15:00" so every browser
// parses it as local time instead of falling back to UTC for legacy strings.
// Returns null for missing/invalid values — never a fabricated "now".
function parseTimestamp(ts) {
  if (!ts) return null;
  const value = String(ts).includes("T") ? ts : String(ts).replace(" ", "T");
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Machine value for <time dateTime>. Undefined when unknown so the DOM
// never carries a wrong-but-plausible instant.
function toMachineDate(date) {
  return date ? date.toISOString() : undefined;
}

// Icon selection is resolved to a string key, then looked up in this static
// module-scope map — no component references are created during render
// (react-hooks/static-components).
function getLogIconKey(log) {
  if (log.type === "employee") {
    if (log.employeeCategory === "contract") {
      if (log.method === "POST") return "FileSignature";
      if (log.method === "DELETE") return "UserMinus";
      return "Briefcase";
    }
    if (log.method === "POST") return "UserPlus";
    if (log.method === "DELETE") return "UserMinus";
    return "UserCog";
  }

  const title = log.title.toLowerCase();
  if (title.includes("backup")) return "DatabaseBackup";
  if (title.includes("restore")) return "RotateCcw";
  if (title.includes("login") || title.includes("logged in")) return "LogIn";
  if (title.includes("password")) return "KeyRound";
  return "Server";
}

const LOG_ICONS = {
  FileSignature,
  UserMinus,
  Briefcase,
  UserPlus,
  UserCog,
  DatabaseBackup,
  RotateCcw,
  LogIn,
  KeyRound,
  Server,
};

function formatMethodLabel(method, action) {
  if (!method) return "";

  // Use raw action for more precise labels
  const actionLower = String(action || "").toLowerCase();

  if (actionLower.startsWith("restored") || actionLower.includes("restored")) {
    return "Restored";
  }
  if (actionLower.startsWith("created") || actionLower.startsWith("added")) {
    return "Added";
  }

  // Fallback to HTTP method
  switch (method) {
    case "POST": return "Added";
    case "PUT": return "Updated";
    case "DELETE": return "Removed";
    default: return method;
  }
}

function formatSeverityLabel(severity) {
  if (!severity) return "Unknown";
  switch (severity) {
    case "info": return "Informational";
    case "success": return "Completed";
    case "warning": return "Attention needed";
    case "error": return "Failed";
    default: return severity;
  }
}

// Group header: Today / Yesterday / full date, evaluated on the event's
// Philippine calendar day (not the browser's).
function formatGroupLabel(date, now) {
  if (!date) return "Date unavailable";

  const key = DAY_KEY_FORMAT.format(date);
  if (key === DAY_KEY_FORMAT.format(now)) return "Today";
  // Manila has no DST, so a fixed 24h step is a safe "yesterday".
  if (key === DAY_KEY_FORMAT.format(new Date(now.getTime() - 86400000))) {
    return "Yesterday";
  }

  return EVENT_DATE_FORMAT.format(date);
}

// "October 17, 2026 · 04:56 AM" — exact event date and time in Philippine
// local time. Only called with a validated Date.
function formatEventDateTime(date) {
  return `${EVENT_DATE_FORMAT.format(date)} · ${EVENT_TIME_FORMAT.format(date)}`;
}

// The on-screen timestamp, from the raw stored value. The PDF uses this
// so a row reads the same in the table and the PDF. Unknown
// timestamps render "Date unavailable" — never a fabricated "now".
function formatLogTimestamp(timestamp) {
  const date = parseTimestamp(timestamp);
  return date ? formatEventDateTime(date) : "Date unavailable";
}

// Newest first by the parsed event instant. Unknown timestamps sink to the
// bottom instead of crashing or floating to the top as "now".
function sortNewestFirst(logs) {
  return logs.slice().sort((a, b) => {
    const timeA = parseTimestamp(a.timestamp)?.getTime();
    const timeB = parseTimestamp(b.timestamp)?.getTime();
    if (timeA === undefined && timeB === undefined) return 0;
    if (timeA === undefined) return 1;
    if (timeB === undefined) return -1;
    return timeB - timeA;
  });
}

function groupByDate(logs, now) {
  const groups = [];
  let currentLabel = null;

  sortNewestFirst(logs).forEach((log) => {
    const label = formatGroupLabel(parseTimestamp(log.timestamp), now);
    if (label !== currentLabel) {
      groups.push({ label, items: [log] });
      currentLabel = label;
    } else {
      groups[groups.length - 1].items.push(log);
    }
  });

  return groups;
}

// The PDF prints the page's filtered results, newest first — the same rows
// and formatted values the list shows.
const HISTORY_LOG_COLUMNS = buildHistoryLogColumns({
  formatTimestamp: formatLogTimestamp,
  formatMethod: formatMethodLabel,
  severityLabels: SEVERITY_LABELS,
});

function MetricStrip({ logs }) {
  const metrics = [
    {
      label: "Total Entries",
      value: logs.length,
      tone: "neutral",
    },
    {
      label: "Informational",
      value: logs.filter((l) => l.severity === "info").length,
      tone: "info",
    },
    {
      label: "Successful",
      value: logs.filter((l) => l.severity === "success").length,
      tone: "success",
    },
    {
      label: "Requires Attention",
      value: logs.filter(
        (l) => l.severity === "warning" || l.severity === "error",
      ).length,
      tone: "warning",
    },
  ];

  return (
    <div className="history-metrics">
      {metrics.map((metric) => (
        <div
          key={metric.label}
          className={`history-metric history-metric-${metric.tone}`}
        >
          <span className="history-metric-label">{metric.label}</span>
          <span className="history-metric-value">{metric.value}</span>
        </div>
      ))}
    </div>
  );
}

/* ── LOG ENTRY ─────────────────────────────────────────────
   A ruled, table-like record: event icon, narrative block,
   aligned timestamp column, and a disclosure affordance for
   the structured metadata.                              */

function LogEntry({ log }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = LOG_ICONS[getLogIconKey(log)] || Server;
  const detailsId = `history-record-details-${log.id}`;
  const fields = log.details?.fields ?? [];
  // The event's own timestamp, validated once. null → "Date unavailable".
  const eventDate = parseTimestamp(log.timestamp);

  return (
    <article
      className={`history-record history-record-${log.severity}${expanded ? " history-record-open" : ""}`}
    >
      <button
        type="button"
        className="history-record-toggle"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={detailsId}
      >
        <span className="history-record-icon">
          <Icon size={15} />
        </span>

        <span className="history-record-narrative">
          <span className="history-record-headline">
            <span className="history-record-title">{log.title}</span>

            <span className="history-record-flags">
              {log.employeeCategory && (
                <span
                  className={`history-flag history-flag-${log.employeeCategory}`}
                >
                  {CATEGORY_LABELS[log.employeeCategory] ||
                    log.employeeCategory}
                </span>
              )}
              {log.method && (
                <span
                  className={`history-flag history-flag-method history-flag-${log.method.toLowerCase()}`}
                >
                  {formatMethodLabel(log.method, log.details?.action)}
                </span>
              )}
            </span>
          </span>

          <span className="history-record-summary">{log.description}</span>

          <span className="history-record-parties">
            <span className="history-party">
              <span className="history-party-role">Performed by</span>
              <span className="history-party-name">{log.actor}</span>
            </span>
            {log.employee && (
              <span className="history-party">
                <span className="history-party-role">Subject</span>
                <span className="history-party-name">{log.employee}</span>
              </span>
            )}
          </span>
        </span>

        <span className="history-record-when">
          <time className="history-record-clock" dateTime={toMachineDate(eventDate)}>
            {formatLogTimestamp(log.timestamp)}
          </time>
        </span>

        <span className="history-record-disclosure">
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </span>
      </button>

      {expanded && (
        <div className="history-record-details" id={detailsId}>
          <div className="history-detail-section">
            <h4 className="history-detail-section-title">What happened</h4>
            <p className="history-detail-narrative">
              {log.details?.detail || log.description}
            </p>
          </div>

          <div className="history-detail-grid">
            <div className="history-detail-item">
              <dt>Date & Time</dt>
              <dd>
                {formatLogTimestamp(log.timestamp)}
              </dd>
            </div>

            {log.details?.module && (
              <div className="history-detail-item">
                <dt>Category</dt>
                <dd>{log.details.module}</dd>
              </div>
            )}

            <div className="history-detail-item">
              <dt>Severity</dt>
              <dd className={`history-severity-badge history-severity-${log.severity}`}>
                {formatSeverityLabel(log.severity)}
              </dd>
            </div>

            {log.employeeCategory && (
              <div className="history-detail-item">
                <dt>Employee Type</dt>
                <dd>
                  <span className={`history-category-badge history-category-${log.employeeCategory}`}>
                    {CATEGORY_LABELS[log.employeeCategory] || log.employeeCategory}
                  </span>
                </dd>
              </div>
            )}

            {log.method && (
              <div className="history-detail-item">
                <dt>Action Type</dt>
                <dd>
                  <span className={`history-method-badge history-method-${log.method.toLowerCase()}`}>
                    {formatMethodLabel(log.method, log.details?.action)}
                  </span>
                </dd>
              </div>
            )}

            {log.details?.personnelId && (
              <div className="history-detail-item">
                <dt>Employee ID</dt>
                <dd className="history-detail-ref">{log.details.personnelId}</dd>
              </div>
            )}

            {log.details?.recordId != null && (
              <div className="history-detail-item">
                <dt>Record #</dt>
                <dd className="history-detail-ref">#{log.details.recordId}</dd>
              </div>
            )}
          </div>

          {fields.length > 0 && (
            <div className="history-detail-section">
              <h4 className="history-detail-section-title">Changed fields</h4>
              <div className="history-detail-tags">
                {fields.map((field) => (
                  <span key={field} className="history-detail-tag">
                    {field}
                  </span>
                ))}
              </div>
            </div>
          )}

          {log.details?.source && (
            <div className="history-detail-technical">
              <span className="history-technical-label">Technical</span>
              <span>
                {log.details.source === "audit_log"
                  ? "Audit log"
                  : log.details.source === "system_log"
                    ? "System log"
                    : "Activity log"}
                {log.details.recordId != null && ` • #${log.details.recordId}`}
              </span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function LogFeed({ logs, emptyText, now }) {
  const groups = groupByDate(logs, now);

  if (groups.length === 0) {
    return (
      <div className="history-empty">
        <span className="history-empty-icon">
          <ScrollText size={22} strokeWidth={1.4} />
        </span>
        <h2 className="history-empty-title">No matching entries</h2>
        <p className="history-empty-text">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="history-feed">
      {groups.map((group) => (
        <section key={group.label} className="history-group">
          <div className="history-group-header">
            <h2 className="history-group-label">{group.label}</h2>
            <span className="history-group-rule" />
            <span className="history-group-count">
              {group.items.length}{" "}
              {group.items.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          <div className="history-group-list">
            {group.items.map((log) => (
              <LogEntry key={log.id} log={log} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function History() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Bump to re-fetch from the database (Refresh button).
  const [refreshKey, setRefreshKey] = useState(0);
  const [showCleanupDialog, setShowCleanupDialog] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [activeSubTab, setActiveSubTab] = useState("official");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  // Page clock for the relative labels ("8h ago"). Ticks once a minute so
  // those labels stay honest while the page stays open; event timestamps
  // themselves are never recomputed from it.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timerId = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timerId);
  }, []);

  // Load on mount and whenever Refresh bumps refreshKey. All state updates
  // happen after the await, never synchronously inside the effect body.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const events = await getActivityLogs();
        if (!cancelled) {
          setLogs(events);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const handleRefresh = () => {
    setRefreshKey((key) => key + 1);
    setLoading(true);
  };

  const confirmCleanup = async (scope) => {
    setCleaningUp(true);
    try {
      const result = await purgeHistory(scope);
      setShowCleanupDialog(false);
      setRefreshKey((key) => key + 1);
      setLoading(true);
      if (result.purged > 0) {
        showSuccess(
          `${result.purged} ${result.purged === 1 ? "History record" : "History records"} deleted successfully.`,
          { key: "history-cleanup" },
        );
      } else {
        showInfo("No matching History records were found to delete.", { key: "history-cleanup" });
      }
    } catch {
      showError("Could not delete the selected History records. Please try again.", { key: "history-cleanup" });
    } finally {
      setCleaningUp(false);
    }
  };

  const matchesSearch = useCallback(
    (log) => {
      if (!searchTerm) return true;
      const haystack =
        `${log.title} ${log.description} ${log.actor} ${log.employee || ""} ${log.details?.module || ""} ${log.employeeCategory || ""}`.toLowerCase();
      return haystack.includes(searchTerm.toLowerCase());
    },
    [searchTerm],
  );

  const filteredLogs = useMemo(() => {
    let result = logs;

    if (activeTab === "system") {
      result = result.filter((log) => log.type === "system");
    } else if (activeTab === "employee") {
      result = result.filter(
        (log) =>
          log.type === "employee" && log.employeeCategory === activeSubTab,
      );
    }

    if (severityFilter !== "all") {
      result = result.filter((log) => log.severity === severityFilter);
    }

    result = result.filter(matchesSearch);

    // Newest first by the parsed event instant, across every category —
    // never by formatted date strings, never crashing on unknown times.
    return sortNewestFirst(result);
  }, [logs, activeTab, activeSubTab, severityFilter, matchesSearch]);

  // =======================================================
  // PDF EXPORT
  //
  // The document follows the page's filters and search, so it prints
  // exactly the entries the list shows — one letterhead table, previewed
  // before it is downloaded.
  // =======================================================

  const [exportPreview, setExportPreview] = useState(false);

  const exportPreviewKey = useMemo(
    () => JSON.stringify(buildRecordListRows(HISTORY_LOG_COLUMNS, filteredLogs)),
    [filteredLogs],
  );

  const buildExportPdf = () =>
    exportRecordListPDF(HISTORY_LOG_COLUMNS, filteredLogs, {
      title: "History Logs",
      stem: "history-logs",
      save: false,
    });

  const downloadExportPdf = () =>
    exportRecordListPDF(HISTORY_LOG_COLUMNS, filteredLogs, {
      title: "History Logs",
      stem: "history-logs",
    });

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));

  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const firstResultIndex =
    filteredLogs.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastResultIndex = Math.min(
    currentPage * PAGE_SIZE,
    filteredLogs.length,
  );

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const handleSubTabChange = (sub) => {
    setActiveSubTab(sub);
    setCurrentPage(1);
  };

  const handleSeverityChange = (sev) => {
    setSeverityFilter(sev);
    setCurrentPage(1);
  };

  const handleSearchChange = (e) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1);
  };

  const hasActiveFilters =
    searchTerm ||
    severityFilter !== "all" ||
    activeTab !== "all" ||
    (activeTab === "employee" && activeSubTab !== "official");

  const clearFilters = () => {
    setSearchTerm("");
    setSeverityFilter("all");
    setActiveTab("all");
    setActiveSubTab("official");
    setCurrentPage(1);
  };

  const emptyText =
    activeTab === "system"
      ? "No system activity matches your filters."
      : activeTab === "employee"
        ? activeSubTab === "official"
          ? "No official employee changes match your filters."
          : "No contract of service changes match your filters."
        : "No logs match your current filters.";

  return (
    <>
      <Helmet>
        <title>History Logs | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="history-page archive-page-shell">
        <div className="history-page-header">
          <div className="history-heading">
            <p className="history-kicker">Audit &amp; Monitoring Register</p>
            <h1 className="history-page-title">History Logs</h1>
          </div>

          <div className="history-page-actions">
            {/* Export and Clean Up act on the loaded entries, so they stay
                hidden until the logs have arrived. Refresh stays visible —
                it is how the user retries a slow or failed load. */}
            {!loading && (
              <button
                type="button"
                className="history-btn history-btn-outline"
                onClick={() => setExportPreview(true)}
                disabled={filteredLogs.length === 0}
                title="Preview and export the filtered results to PDF"
              >
                <FileSignature size={14} />
                Export PDF
              </button>
            )}
            <button
              type="button"
              className="history-btn history-btn-outline"
              onClick={handleRefresh}
              disabled={loading}
              title="Reload entries from the database"
            >
              <RefreshCw size={14} className={loading ? "history-spin" : undefined} />
              Refresh
            </button>
            {!loading && (
              <button
                type="button"
                className="history-btn history-btn-danger"
                onClick={() => setShowCleanupDialog(true)}
                title="Permanently delete history entries"
              >
                <Trash2 size={14} />
                Clean Up
              </button>
            )}
          </div>
        </div>

        <MetricStrip logs={logs} />

        <div className="history-filter-panel">
          <HistoryTabs
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            activeSubTab={activeSubTab}
            setActiveSubTab={handleSubTabChange}
            counts={{
              all: logs.length,
              system: logs.filter((l) => l.type === "system").length,
              employee: logs.filter((l) => l.type === "employee").length,
              official: logs.filter(
                (l) =>
                  l.type === "employee" && l.employeeCategory === "official",
              ).length,
              contract: logs.filter(
                (l) =>
                  l.type === "employee" && l.employeeCategory === "contract",
              ).length,
            }}
          />

          <div className="history-tools">
            <label className="history-search">
              <Search size={14} />
              <input
                type="text"
                value={searchTerm}
                onChange={handleSearchChange}
                placeholder="Search entries by title, actor or record"
                aria-label="Search history entries"
              />
              {searchTerm && (
                <button
                  type="button"
                  className="history-search-clear"
                  onClick={() => setSearchTerm("")}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </label>

            <div className="history-tool-group">
              <Filter size={13} />
              <FilterDropdown
                label="Severity"
                value={severityFilter === "all" ? "" : severityFilter}
                onChange={(val) => handleSeverityChange(val || "all")}
                options={[
                  { value: "all", label: "All" },
                  { value: "info", label: "Notice" },
                  { value: "success", label: "Warning" },
                  { value: "warning", label: "Critical" },
                ]}
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className="history-btn history-btn-ghost"
                onClick={clearFilters}
              >
                <X size={13} />
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="history-results-bar">
          <span className="history-results-text">
            {loading
              ? "Loading entries…"
              : filteredLogs.length === 0
                ? "No entries"
                : `Showing ${firstResultIndex}–${lastResultIndex} of ${
                    filteredLogs.length
                  } ${filteredLogs.length === 1 ? "entry" : "entries"}`}
          </span>

          <span className="history-results-sort">
            <ArrowDown size={12} />
            Newest first
          </span>
        </div>

        {loading ? (
          <PageLoader message="Loading history records..." />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Entries unavailable"
            detail={error}
          />
        ) : (
          <LogFeed logs={paginatedLogs} emptyText={emptyText} now={now} />
        )}

        {!loading && !error && totalPages > 1 && (
          <nav className="history-pagination" aria-label="History pages">
            <span className="history-pagination-status">
              Page {currentPage} of {totalPages}
            </span>

            <div className="history-pagination-controls">
              <button
                type="button"
                className="history-page-btn"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => p - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft size={15} />
              </button>

              <div className="history-page-numbers">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                  (page) => (
                    <button
                      key={page}
                      type="button"
                      className={`history-page-num${page === currentPage ? " active" : ""}`}
                      onClick={() => setCurrentPage(page)}
                      aria-current={page === currentPage ? "page" : undefined}
                    >
                      {page}
                    </button>
                  ),
                )}
              </div>

              <button
                type="button"
                className="history-page-btn"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => p + 1)}
                aria-label="Next page"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </nav>
        )}
      </div>

      {/* =====================================================
          EXPORT PREVIEW — the PDF is shown before it is downloaded.
      ===================================================== */}

      {exportPreview && (
        <ExportPreviewModal
          title="Export History Logs"
          formats={["pdf"]}
          formatHints={{ pdf: "Print-ready table of the filtered entries" }}
          previewKey={exportPreviewKey}
          buildPdf={buildExportPdf}
          onDownload={{ pdf: downloadExportPdf }}
          onClose={() => setExportPreview(false)}
        />
      )}

      {showCleanupDialog && (
        <HistoryCleanupDialog
          busy={cleaningUp}
          onConfirm={confirmCleanup}
          onCancel={() => setShowCleanupDialog(false)}
        />
      )}
    </>
  );
}