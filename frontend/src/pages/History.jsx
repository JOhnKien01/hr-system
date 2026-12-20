import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
  DatabaseBackup,
  FileDown,
  Server,
  UserPlus,
  UserCog,
  UserMinus,
  LogIn,
  KeyRound,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Briefcase,
  FileSignature,
  Trash2,
  ScrollText,
  Info,
  CheckCircle2,
  AlertTriangle,
  CalendarDays,
  Clock,
  UsersRound,
} from "lucide-react";

import HistoryTabs from "../components/archive/HistoryTabs";
import SearchBar from "../components/ui/SearchBar";
import FilterDropdown from "../components/ui/FilterDropdown";
import HistoryCleanupDialog from "../components/archive/HistoryCleanupDialog";
import LoadStateMessage from "../components/ui/LoadStateMessage";
import PageLoader from "../components/ui/PageLoader";
import ExportPreviewModal from "../components/ui/ExportPreviewModal";
import { getActivityLogs, purgeHistory } from "../api/historyApi";
import {
  buildRecordListRows,
  exportRecordListPDF,
} from "../utils/recordListExport";
import { buildHistoryLogColumns } from "../utils/historyLogColumns";
import { showError, showInfo, showSuccess } from "../utils/toast";
import "../styles/pages/History.css";
import "../styles/components/EmployeeToolbar.css";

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

// Icon colour follows the activity type: red for deletions, purple for
// contract/record-edit operations, green for successes, orange for
// warnings, blue for everything else (general updates and actions).
function getLogIconTone(log) {
  if (log.method === "DELETE") return "danger";
  if (log.employeeCategory === "contract" && log.method) return "purple";
  if (log.method) return "blue";
  if (log.severity === "success") return "green";
  if (log.severity === "warning" || log.severity === "error") return "orange";
  return "blue";
}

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

// "What happened" text for the expanded record. The stored detail value is
// often just the employee name, a field list, or text already in the summary,
// so show the full sentence from the event description instead. Keep a stored
// note only when it adds context the summary does not have.
function getWhatHappened(log) {
  const description = String(log.description || "").trim();
  const raw = String(log.details?.detail || "").trim();
  if (!raw || !description) return description || raw;

  const lowerDescription = description.toLowerCase();
  const lowerRaw = raw.toLowerCase();
  const employee = String(log.employee || "").trim().toLowerCase();

  if (
    lowerRaw === lowerDescription ||
    lowerDescription.includes(lowerRaw) ||
    (employee && lowerRaw === employee)
  ) {
    return description;
  }

  if (/^removal reason:/i.test(raw)) {
    return `${description.replace(/\.$/, "")} ${raw}.`;
  }
  if (raw.includes("→")) {
    return `${description.replace(/\.$/, "")} Period covered: ${raw}.`;
  }

  return description;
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

// Separate date / time parts for the entry row's calendar + clock lines.
function formatEventDatePart(date) {
  return date ? EVENT_DATE_FORMAT.format(date) : "Date unavailable";
}

function formatEventTimePart(date) {
  return date ? EVENT_TIME_FORMAT.format(date) : "";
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

// ── Date search ────────────────────────────────────────────────────────────
// A typed date is parsed into a "YYYY-MM-DD" day key and compared against the
// entry's own Manila calendar day — never by matching display text.
// Recognised formats: "November 7, 2026", "Nov 7, 2026", "2026-11-07",
// "07/11/2026" (day/month, as used in the Philippines), plus "7 November 2026".
const SEARCH_MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
  april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
  august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10,
  oct: 10, november: 11, nov: 11, december: 12, dec: 12,
};

// Validates a calendar date and returns its "YYYY-MM-DD" day key (or null).
function makeSearchDay(year, month, day) {
  if (month < 1 || month > 12 || day < 1) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const SEARCH_DATE_PATTERNS = [
  { re: /(\d{4})-(\d{1,2})-(\d{1,2})/, make: (m) => makeSearchDay(+m[1], +m[2], +m[3]) },
  { re: /(\d{1,2})\/(\d{1,2})\/(\d{4})/, make: (m) => makeSearchDay(+m[3], +m[2], +m[1]) },
  {
    re: /([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/,
    make: (m) => {
      const month = SEARCH_MONTHS[m[1].toLowerCase()];
      return month ? makeSearchDay(+m[3], month, +m[2]) : null;
    },
  },
  {
    re: /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?,?\s+(\d{4})/,
    make: (m) => {
      const month = SEARCH_MONTHS[m[2].toLowerCase()];
      return month ? makeSearchDay(+m[3], month, +m[1]) : null;
    },
  },
];

// Extracts the first date from a search term. Returns { day, rest } where
// `day` is the "YYYY-MM-DD" key and `rest` is the remaining keyword text
// ("" when the term is only a date). { day: null, rest: <lowercased term> }
// when no date is present.
function extractSearchDate(term) {
  const text = String(term).trim();
  for (const { re, make } of SEARCH_DATE_PATTERNS) {
    const match = text.match(re);
    if (!match) continue;
    const day = make(match);
    if (!day) continue;
    const rest = text
      .replace(match[0], "")
      .replace(/[\s,]+/g, " ")
      .trim()
      .toLowerCase();
    return { day, rest };
  }
  return { day: null, rest: text.toLowerCase() };
}

function groupByDate(logs, now, sortOrder = "newest") {
  const ordered =
    sortOrder === "newest"
      ? sortNewestFirst(logs)
      : sortNewestFirst(logs).reverse();

  const groups = [];
  let currentKey = null;

  ordered.forEach((log) => {
    const date = parseTimestamp(log.timestamp);
    // The Manila calendar day is the group key, so "Today" and a full date
    // with the same entries never split into two groups.
    const key = date ? DAY_KEY_FORMAT.format(date) : "unknown";
    const label = formatGroupLabel(date, now);
    if (key !== currentKey) {
      groups.push({ key, label, items: [log] });
      currentKey = key;
    } else {
      groups[groups.length - 1].items.push(log);
    }
  });

  return groups;
}

// The Manila day key of one entry, used to decide the newest date group.
function getDayKey(log) {
  const date = parseTimestamp(log.timestamp);
  return date ? DAY_KEY_FORMAT.format(date) : "unknown";
}

// The PDF prints the page's filtered results, newest first — the same rows
// and formatted values the list shows.
const HISTORY_LOG_COLUMNS = buildHistoryLogColumns({
  formatTimestamp: formatLogTimestamp,
  formatMethod: formatMethodLabel,
  severityLabels: SEVERITY_LABELS,
});

// Same static-map pattern as LOG_ICONS: module-scope component references
// only, so no components are created during render.
const METRIC_ICONS = {
  neutral: ScrollText,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
};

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
      {metrics.map((metric) => {
        const MetricIcon = METRIC_ICONS[metric.tone];

        return (
          <div
            key={metric.label}
            className={`history-metric history-metric-${metric.tone}`}
          >
            <span className="history-metric-icon">
              <MetricIcon size={19} strokeWidth={2} />
            </span>
            <span className="history-metric-copy">
              <span className="history-metric-label">{metric.label}</span>
              <span className="history-metric-value">{metric.value}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ── LOG ENTRY ─────────────────────────────────────────────
   A ruled, table-like record: event icon, narrative block,
   aligned timestamp column, and a disclosure affordance for
   the structured metadata. Records fold by date group; a
   record's own details open on their own.                  */

function LogEntry({ log }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = LOG_ICONS[getLogIconKey(log)] || Server;
  // Activity source for the outlined right-side badge.
  const isSystem = log.type !== "employee";
  const WhenBadgeIcon = isSystem ? Server : UsersRound;
  const sourceLabel = isSystem ? "System" : "Employee";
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
        <span className={`history-record-icon history-icon-${getLogIconTone(log)}`}>
          <Icon size={18} />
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
          <span className="history-when-badge">
            <WhenBadgeIcon size={12} />
            {sourceLabel}
          </span>

          <time className="history-when-day" dateTime={toMachineDate(eventDate)}>
            <CalendarDays size={13} />
            {formatEventDatePart(eventDate)}
          </time>

          {eventDate && (
            <span className="history-when-time">
              <Clock size={13} />
              {formatEventTimePart(eventDate)}
            </span>
          )}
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
              {getWhatHappened(log)}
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

function LogFeed({
  logs,
  emptyText,
  now,
  sortOrder = "newest",
  openDayKey,
  onToggleDay,
}) {
  const groups = groupByDate(logs, now, sortOrder);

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
      {groups.map((group) => {
        const open = group.key === openDayKey;
        const listId = `history-group-${group.key}`;

        return (
          <section
            key={group.key}
            className={`history-group${open ? " history-group-open" : ""}`}
          >
            <button
              type="button"
              className="history-group-header"
              onClick={() => onToggleDay(group.key)}
              aria-expanded={open}
              aria-controls={listId}
            >
              <CalendarDays size={15} strokeWidth={1.8} />
              <h2 className="history-group-label">{group.label}</h2>
              <span className="history-group-rule" />
              <span className="history-group-count">
                {group.items.length}{" "}
                {group.items.length === 1 ? "entry" : "entries"}
              </span>
              <span className="history-group-disclosure">
                {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </span>
            </button>

            {open && (
              <div className="history-group-list" id={listId}>
                {group.items.map((log) => (
                  <LogEntry key={log.id} log={log} />
                ))}
              </div>
            )}
          </section>
        );
      })}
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
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("employee");
  const [activeSubTab, setActiveSubTab] = useState("official");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  // Infinite scroll: how many of the matching entries are currently shown.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  // Which date group is open. `undefined` means "not chosen yet", so the
  // newest date opens by itself; null means the user closed every date.
  const [openDayKey, setOpenDayKey] = useState(undefined);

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

  const confirmCleanup = async (scope, passcode) => {
    setCleaningUp(true);
    try {
      // The passcode is re-verified by the server before it deletes anything.
      const result = await purgeHistory(scope, passcode);
      setShowCleanupDialog(false);
      setRefreshKey((key) => key + 1);
      setOpenDayKey(undefined);
      setLoading(true);
      if (result.purged > 0) {
        showSuccess(
          `${result.purged} ${result.purged === 1 ? "History record" : "History records"} deleted successfully.`,
          { key: "history-cleanup" },
        );
      } else {
        showInfo("No matching History records were found to delete.", { key: "history-cleanup" });
      }
    } catch (err) {
      // Actionable passcode answers stay in the dialog; everything else gets
      // the page's usual toast plus a generic inline message.
      if (err?.status === 400 || err?.status === 401 || err?.status === 423) throw err;
      const message = "Could not delete the selected History records. Please try again.";
      showError(message, { key: "history-cleanup" });
      throw new Error(message, { cause: err });
    } finally {
      setCleaningUp(false);
    }
  };

  // Distinct calendar days present in the loaded logs (Manila), newest
  // first — the pool the date autocomplete suggests from.
  const dateSuggestions = useMemo(() => {
    const seen = new Map();
    for (const log of logs) {
      const date = parseTimestamp(log.timestamp);
      if (!date) continue;
      const day = DAY_KEY_FORMAT.format(date);
      if (!seen.has(day)) seen.set(day, EVENT_DATE_FORMAT.format(date));
    }
    return [...seen.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [logs]);

  const matchesSearch = useCallback(
    (log) => {
      if (!searchTerm) return true;

      const haystack =
        `${log.title} ${log.description} ${log.actor} ${log.employee || ""} ${log.details?.module || ""} ${log.employeeCategory || ""} ${formatLogTimestamp(log.timestamp)}`.toLowerCase();

      // A date anywhere in the term matches the entry's own calendar day
      // (Manila), and any remaining keywords must also match the record.
      const { day, rest } = extractSearchDate(searchTerm);
      if (day) {
        const date = parseTimestamp(log.timestamp);
        if (!date || DAY_KEY_FORMAT.format(date) !== day) return false;
        return rest ? haystack.includes(rest) : true;
      }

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

    // Sorted by the parsed event instant across every category — never by
    // formatted date strings, never crashing on unknown times.
    return sortOrder === "newest" ? sortNewestFirst(result) : sortNewestFirst(result).reverse();
  }, [logs, activeTab, activeSubTab, severityFilter, sortOrder, matchesSearch]);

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

  const visibleLogs = filteredLogs.slice(0, visibleCount);
  const hasMore = filteredLogs.length > visibleCount;
  const shownCount = Math.min(visibleCount, filteredLogs.length);

  // The newest shown date (by event time, whatever the sort order) opens by
  // default. Every older date stays collapsed.
  const newestVisibleDayKey = visibleLogs.length
    ? getDayKey(sortNewestFirst(visibleLogs)[0])
    : null;
  const openGroupKey =
    openDayKey === undefined ? newestVisibleDayKey : openDayKey;
  // Opening a date collapses the other one; clicking the open date closes it.
  const toggleDay = (key) => setOpenDayKey(openGroupKey === key ? null : key);

  // Any change of the shown set returns to the default: newest date open,
  // older dates collapsed.
  const resetOpenDay = () => setOpenDayKey(undefined);

  // Infinite scroll: a sentinel below the list loads the next page as the
  // user scrolls to it. The effect re-runs on every page so a sentinel
  // still on screen after appending keeps loading until everything shows.
  const sentinelRef = useRef(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!hasMore || !sentinel) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((count) => count + PAGE_SIZE);
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  // Date autocomplete: when the typed term looks like a date fragment and
  // isn't already a complete parseable date, suggest real dates from the
  // logs that contain it (long, short, ISO and day/month variants).
  const trimmedSearch = searchTerm.trim();
  const { day: parsedDay } = extractSearchDate(trimmedSearch);
  const suggestions =
    suggestOpen && trimmedSearch.length >= 2 && !parsedDay
      ? dateSuggestions
          .filter(([day, label]) => {
            const [y, mo, d] = day.split("-");
            const variants = [
              label.toLowerCase(),
              `${+mo}/${+d}/${y}`,
              day,
            ];
            const term = trimmedSearch.toLowerCase();
            return variants.some((v) => v.includes(term));
          })
          .slice(0, 8)
      : [];

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const handleSubTabChange = (sub) => {
    setActiveSubTab(sub);
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const handleSeverityChange = (sev) => {
    setSeverityFilter(sev);
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const handleSearchChange = (e) => {
    setSearchTerm(e.target.value);
    setSuggestOpen(true);
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const selectSuggestion = (label) => {
    setSearchTerm(label);
    setSuggestOpen(false);
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const handleSortChange = (order) => {
    setSortOrder(order);
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const hasActiveFilters =
    searchTerm ||
    severityFilter !== "all" ||
    sortOrder !== "newest" ||
    activeTab !== "employee" ||
    (activeTab === "employee" && activeSubTab !== "official");

  // The same removable chips the Employees, COS/JO and Positions pages show.
  const activeFilterList = useMemo(() => {
    const list = [];
    if (searchTerm) {
      list.push({
        key: "search",
        label: `Search: ${searchTerm}`,
        clear: () => {
          setSearchTerm("");
          setSuggestOpen(false);
        },
      });
    }
    if (severityFilter !== "all") {
      list.push({
        key: "severity",
        label: `Severity: ${SEVERITY_LABELS[severityFilter] || severityFilter}`,
        clear: () => setSeverityFilter("all"),
      });
    }
    if (sortOrder !== "newest") {
      list.push({
        key: "sort",
        label: "Sort: Oldest First",
        clear: () => setSortOrder("newest"),
      });
    }
    return list;
  }, [searchTerm, severityFilter, sortOrder]);

  const clearFilters = () => {
    setSearchTerm("");
    setSuggestOpen(false);
    setSeverityFilter("all");
    setSortOrder("newest");
    setActiveTab("employee");
    setActiveSubTab("official");
    setVisibleCount(PAGE_SIZE);
    resetOpenDay();
  };

  const emptyText =
    activeTab === "system"
      ? "No technical activity matches your filters."
      : activeSubTab === "official"
        ? "No official employee changes match your filters."
        : "No contract of service changes match your filters.";

  return (
    <>
      <Helmet>
        <title>History Logs | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="history-page archive-page-shell">
        <div className="history-page-header">
          <div className="history-heading">
            <h1 className="history-page-title">
              History Logs
              <span className="history-total-number">{logs.length}</span>
            </h1>
          </div>

          <div className="history-page-actions">
            {/* Export and Clean Up act on the loaded entries, so they stay
                hidden until the logs have arrived. There is no Refresh
                button: the feed is pushed live (webhooks), so a manual reload
                would only duplicate what already arrives. */}
            {!loading && (
              <button
                type="button"
                className="history-btn history-btn-export"
                onClick={() => setExportPreview(true)}
                disabled={filteredLogs.length === 0}
                title="Preview and export the filtered results to PDF"
              >
                <FileDown size={16} />
                Export PDF
              </button>
            )}
            {!loading && (
              <button
                type="button"
                className="history-btn history-btn-danger"
                onClick={() => setShowCleanupDialog(true)}
                title="Permanently delete history entries"
              >
                <Trash2 size={16} />
                Clean Up
              </button>
            )}
          </div>
        </div>

        <MetricStrip logs={logs} />

        <div className="history-tabs-row">
          <HistoryTabs
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            activeSubTab={activeSubTab}
            setActiveSubTab={handleSubTabChange}
            counts={{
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
        </div>

        <div className="history-toolbar search-filter-row">
          <div
            className="history-search-wrap"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setSuggestOpen(false);
              }
            }}
          >
            <SearchBar
              id="history-search-input"
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="history-suggest-list"
              autoComplete="off"
              value={searchTerm}
              onChange={handleSearchChange}
              onFocus={() => setSuggestOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setSuggestOpen(false);
              }}
              onClear={() => setSearchTerm("")}
              placeholder="Search by title, actor, record or date"
              ariaLabel="Search history entries"
            />

            {suggestions.length > 0 && (
              <ul className="history-suggest" id="history-suggest-list" role="listbox">
                {suggestions.map(([day, label]) => (
                  <li key={day}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="history-suggest-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectSuggestion(label);
                      }}
                    >
                      <CalendarDays size={13} />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <FilterDropdown
            label="Severity"
            allLabel="All severities"
            value={severityFilter === "all" ? "" : severityFilter}
            onChange={(val) => handleSeverityChange(val || "all")}
            options={[
              { value: "info", label: "Informational" },
              { value: "success", label: "Successful" },
              { value: "warning", label: "Warning" },
              { value: "error", label: "Error" },
            ]}
          />

          <FilterDropdown
            label="Sort"
            allLabel="Newest first"
            value={sortOrder === "newest" ? "" : "oldest"}
            onChange={(val) => handleSortChange(val || "newest")}
            options={[{ value: "oldest", label: "Oldest first" }]}
          />
        </div>

        {hasActiveFilters && (
          <div className="employees-active-chips history-active-chips">
            {activeFilterList.map((filter) => (
              <button
                key={filter.key}
                type="button"
                className="employees-chip"
                onClick={() => {
                  filter.clear();
                  resetOpenDay();
                }}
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

        <div className="history-results-bar">
          <span className="history-results-text">
            {loading
              ? "Loading entries…"
              : filteredLogs.length === 0
                ? "No entries"
                : `Showing ${shownCount} of ${filteredLogs.length} ${
                    filteredLogs.length === 1 ? "entry" : "entries"
                  }`}
          </span>
        </div>

        {loading ? (
          <PageLoader message="Loading history records..." />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Entries unavailable"
            pageName="History"
            detail={error}
          />
        ) : (
          <LogFeed
            logs={visibleLogs}
            emptyText={emptyText}
            now={now}
            sortOrder={sortOrder}
            openDayKey={openGroupKey}
            onToggleDay={toggleDay}
          />
        )}

        {!loading && !error && filteredLogs.length > 0 && (
          <div className="history-more">
            <p className="history-more-count">
              Showing {shownCount} of {filteredLogs.length}{" "}
              {filteredLogs.length === 1 ? "entry" : "entries"}
            </p>
            {hasMore && <div ref={sentinelRef} className="history-scroll-sentinel" />}
          </div>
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