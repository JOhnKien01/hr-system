import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import jsPDF from "jspdf";
import { downloadCSVFile, savePDFDocument } from "../utils/exportFile";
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
  Download,
  ChevronDown,
  ChevronUp,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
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
import { getActivityLogs, purgeHistory } from "../api/historyApi";
import { showError, showSuccess } from "../utils/toast";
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

// The on-screen timestamp, from the raw stored value. Every export uses this
// so a row reads the same in the table, the CSV and the PDF. Unknown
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

function exportToCSV(logs) {
  const headers = [
    "ID",
    "Type",
    "Category",
    "Method",
    "Title",
    "Description",
    "Actor",
    "Employee",
    "Severity",
    "Timestamp",
  ];

  const dataRows = logs.map((log) => [
    log.id,
    log.type,
    log.employeeCategory || "Not specified",
    log.method || "Not specified",
    log.title,
    log.description,
    log.actor,
    log.employee || "Not specified",
    log.severity,
    formatLogTimestamp(log.timestamp),
  ]);

  const dateStr = DAY_KEY_FORMAT.format(new Date());
  downloadCSVFile(`audit-log-${dateStr}.csv`, headers, dataRows);
}

/* ── PDF EXPORT ──────────────────────────────────────────────
   Generates a professional government/enterprise-style audit log
   report PDF with title, metadata, filtered dataset, and a clean
   table. Prompts a Save dialog (File System Access API) so the
   user chooses the destination folder; falls back to a plain
   browser download where the API is unavailable.                */

async function exportToPDF(logs) {
  const doc = new jsPDF("p", "mm", "a4");

  // ── Report metadata ───────────────────────────────────────
  const orgName = "HR Audit System";
  const generatedAt = new Date();
  const generatedBy = typeof window !== "undefined"
    ? localStorage.getItem("hris_actor_email") || "System"
    : "System";

  // Helper: format the event's own timestamp for PDF (Philippine local time).
  const fmt = (ts) => formatLogTimestamp(ts);

  // Helper: format method label
  function fmtMethod(method) {
    if (!method) return "—";
    const m = method.toUpperCase();
    if (m === "POST") return "Added";
    if (m === "PUT") return "Updated";
    if (m === "DELETE") return "Removed";
    return method;
  }

  // Helper: truncate text to max characters
  function truncate(str, maxLen) {
    if (!str) return "";
    if (str.length <= maxLen) return str;
    return str.substring(0, maxLen) + "…";
  }

  const headers = ["Date/Time", "User", "Action", "Module", "Record", "Description", "Status"];

  // Row payload matching the header order
  const rowValues = (log) => [
    fmt(log.timestamp),
    log.actor || "—",
    fmtMethod(log.method),
    log.details?.module || "—",
    log.details?.recordId !== undefined && log.details.recordId !== null
      ? `#${log.details.recordId}`
      : "—",
    truncate(log.description, 60),
    SEVERITY_LABELS[log.severity] || log.severity || "—",
  ];

  // ── Build PDF ─────────────────────────────────────────────
  const pageWidth = doc.getPageWidth(); // typically 210mm (A4)
  const pageHeight = doc.getPageHeight(); // typically 297mm (A4)
  const topMargin = 15;
  const bottomMargin = 20;
  const leftMargin = 15;
  const usableWidth = pageWidth - leftMargin - 15;

  const headerFontSize = 7;
  const cellFontSize = 6;
  const rowHeight = 5;

  // Column widths, distributed proportionally across the usable width
  const colWeights = [30, 24, 18, 24, 14, 50, 20];
  const weightTotal = colWeights.reduce((sum, w) => sum + w, 0);
  const colWidth = colWeights.map((w) => (w / weightTotal) * usableWidth);
  const colX = [];
  let cursorX = leftMargin;
  colWidth.forEach((w) => {
    colX.push(cursorX);
    cursorX += w;
  });

  // Trim text so it never spills into the neighbouring column
  const fitText = (text, maxWidth) => {
    if (doc.getTextWidth(text) <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && doc.getTextWidth(`${t}…`) > maxWidth) t = t.slice(0, -1);
    return `${t}…`;
  };

  // Title block
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text("Audit Log Report", pageWidth / 2, 20, { align: "center" });

  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text(`Organization: ${orgName}`, pageWidth / 2, 30, { align: "center" });

  doc.setFontSize(10);
  doc.text(`Report Generated: ${generatedAt.toLocaleString()}`, pageWidth / 2, 38, {
    align: "center",
  });

  doc.text(`Generated By: ${generatedBy}`, pageWidth / 2, 46, { align: "center" });

  // Filters applied section
  let yPos = 58;
  doc.setFontSize(9);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(0);
  doc.text("Filters Applied:", leftMargin, yPos);
  yPos += 5;

  doc.text("Date Range: All records", leftMargin, yPos);
  yPos += 4;
  doc.text("User: All users", leftMargin, yPos);
  yPos += 4;
  doc.text("Action: All actions", leftMargin, yPos);
  yPos += 8;

  // Table header (also re-drawn after a page break)
  const drawTableHeader = (y) => {
    doc.setFontSize(headerFontSize);
    doc.setFont("helvetica", "bold");
    doc.setFillColor(0x1a, 0x3c, 0x6e);
    doc.setTextColor(255);
    for (let i = 0; i < headers.length; i++) {
      doc.rect(colX[i], y, colWidth[i], 6, "F");
      doc.text(headers[i], colX[i] + 1, y + 4);
    }
    return y + 6;
  };

  yPos = drawTableHeader(yPos);

  // Table data rows (start a new page when the footer is reached)
  doc.setFontSize(cellFontSize);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0x00, 0x00, 0x00);
  doc.setDrawColor(220, 224, 230);

  if (!logs.length) {
    doc.setFont("helvetica", "italic");
    doc.text("No records match the current filters.", leftMargin, yPos + 4);
    yPos += 8;
  }

  logs.forEach((log, rowIdx) => {
    if (yPos + rowHeight > pageHeight - bottomMargin) {
      doc.addPage();
      yPos = drawTableHeader(topMargin);
    }

    if (rowIdx % 2 === 0) {
      doc.setFillColor(244, 246, 250);
      doc.rect(leftMargin, yPos, usableWidth, rowHeight, "F");
    }

    const values = rowValues(log);
    for (let i = 0; i < headers.length; i++) {
      doc.text(fitText(values[i], colWidth[i] - 2), colX[i] + 1, yPos + 3.4);
    }
    doc.line(leftMargin, yPos + rowHeight, leftMargin + usableWidth, yPos + rowHeight);

    yPos += rowHeight;
  });

  // Page numbers - add footer to each page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(120);
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 10,
      { align: "center" }
    );
  }

  // Save PDF via the folder picker (or plain download as fallback)
  const safeDate = generatedAt.toISOString().replace(/[:.]/g, "-").slice(0, 16);
  await savePDFDocument(doc, `audit-log-report-${safeDate}.pdf`);
}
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
      await purgeHistory(scope);
      setShowCleanupDialog(false);
      setRefreshKey((key) => key + 1);
      setLoading(true);
      showSuccess("History cleaned up.", { key: "history-cleanup" });
    } catch (err) {
      showError(`Cleanup failed: ${err.message}`, { key: "history-cleanup" });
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
            <p className="history-page-subtitle">
              Authoritative record of system activity and employee record
              changes, listed newest first.
            </p>
          </div>

          <div className="history-page-actions">
            <button
              type="button"
              className="history-btn history-btn-outline"
              onClick={() => exportToCSV(filteredLogs)}
              title="Export the filtered results to CSV"
            >
              <Download size={14} />
              Export CSV
            </button>
            <button
              type="button"
              className="history-btn history-btn-outline"
              onClick={() => exportToPDF(filteredLogs)}
              title="Export the filtered results to PDF"
            >
              <FileSignature size={14} />
              Export PDF
            </button>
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
            <button
              type="button"
              className="history-btn history-btn-danger"
              onClick={() => setShowCleanupDialog(true)}
              title="Permanently delete history entries"
            >
              <Trash2 size={14} />
              Clean Up
            </button>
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
          <div className="history-empty">
            <span className="history-empty-icon">
              <Clock size={22} strokeWidth={1.4} />
            </span>
            <h2 className="history-empty-title">Loading history</h2>
            <p className="history-empty-text">
              Retrieving activity entries from the database.
            </p>
          </div>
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