import { useCallback, useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
  DatabaseBackup,
  RefreshCw,
  Search,
  Server,
  UsersRound,
  UserPlus,
  UserCog,
  UserMinus,
  LogIn,
  KeyRound,
  RotateCcw,
  Download,
  ChevronDown,
  ChevronUp,
  Calendar,
  Activity,
  ShieldCheck,
  AlertTriangle,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  Briefcase,
  Building2,
  UserCheck,
  FileSignature,
} from "lucide-react";

import HistoryTabs from "../components/HistoryTabs";
import FilterDropdown from "../components/FilterDropdown";
import NotSpecified from "../components/NotSpecified";
import "../styles/pages/History.css";

const historyLogs = [
  {
    id: 1,
    type: "employee",
    employeeCategory: "official",
    method: "PUT",
    title: "Employee profile updated",
    description: "Contact details and job title were revised for Maria Santos.",
    actor: "HR Admin",
    employee: "Maria Santos",
    severity: "info",
    timestamp: "2026-08-04 09:15",
    details: {
      fields: ["Contact Number", "Job Title", "Department"],
      ip: "192.168.1.45",
      module: "Employee Management",
    },
  },
  {
    id: 2,
    type: "employee",
    employeeCategory: "official",
    method: "PUT",
    title: "Promotion approved",
    description: "A salary grade adjustment was approved for James Rivera.",
    actor: "Department Head",
    employee: "James Rivera",
    severity: "success",
    timestamp: "2026-08-03 16:40",
    details: {
      fields: ["Salary Grade", "Position Title"],
      ip: "192.168.1.12",
      module: "Employee Management",
    },
  },
  {
    id: 3,
    type: "system",
    method: null,
    title: "Password reset requested",
    description: "A secure password reset was initiated for a user account.",
    actor: "System",
    severity: "warning",
    timestamp: "2026-08-03 12:05",
    details: {
      fields: ["Password"],
      ip: "192.168.1.78",
      module: "Authentication",
    },
  },
  {
    id: 4,
    type: "system",
    method: null,
    title: "Backup completed",
    description: "A full backup of HR records was completed successfully.",
    actor: "System",
    severity: "success",
    timestamp: "2026-08-02 22:10",
    details: {
      fields: [],
      ip: "Internal",
      module: "Backup & Recovery",
    },
  },
  {
    id: 5,
    type: "employee",
    employeeCategory: "official",
    method: "POST",
    title: "Employee record added",
    description:
      "A new employee was added to the directory and assigned a role.",
    actor: "HR Admin",
    employee: "Cynthia Gomez",
    severity: "info",
    timestamp: "2026-08-02 08:30",
    details: {
      fields: ["Full Name", "Department", "Role", "Contact"],
      ip: "192.168.1.45",
      module: "Employee Management",
    },
  },
  {
    id: 6,
    type: "system",
    method: null,
    title: "Restore log generated",
    description:
      "A historical restore action was logged after a recovery request.",
    actor: "Administrator",
    severity: "warning",
    timestamp: "2026-08-01 18:20",
    details: {
      fields: [],
      ip: "192.168.1.10",
      module: "Backup & Recovery",
    },
  },
  {
    id: 7,
    type: "system",
    method: null,
    title: "User logged in",
    description: "Juan Dela Cruz signed in from a new device.",
    actor: "Juan Dela Cruz",
    severity: "info",
    timestamp: "2026-08-01 07:52",
    details: {
      fields: [],
      ip: "192.168.1.88",
      module: "Authentication",
      device: "Chrome / Windows 11",
    },
  },
  {
    id: 8,
    type: "employee",
    employeeCategory: "official",
    method: "DELETE",
    title: "Employee record removed",
    description: "An employee record was soft-deleted from the directory.",
    actor: "HR Admin",
    employee: "Peter Alcaraz",
    severity: "warning",
    timestamp: "2026-07-31 14:02",
    details: {
      fields: ["All Records"],
      ip: "192.168.1.45",
      module: "Employee Management",
    },
  },
  {
    id: 9,
    type: "employee",
    employeeCategory: "contract",
    method: "POST",
    title: "Contract of Service added",
    description:
      "A new Contract of Service employee was added with an active contract.",
    actor: "HR Admin",
    employee: "Roberto Cruz",
    severity: "info",
    timestamp: "2026-08-04 11:20",
    details: {
      fields: [
        "Full Name",
        "Contract No.",
        "Contract Start",
        "Contract End",
        "Designation",
      ],
      ip: "192.168.1.45",
      module: "Contract of Service",
    },
  },
  {
    id: 10,
    type: "employee",
    employeeCategory: "contract",
    method: "PUT",
    title: "Contract renewed",
    description: "A 6-month contract renewal was approved for Andrea Lim.",
    actor: "Department Head",
    employee: "Andrea Lim",
    severity: "success",
    timestamp: "2026-08-03 14:10",
    details: {
      fields: ["Contract End", "Contract No."],
      ip: "192.168.1.12",
      module: "Contract of Service",
    },
  },
  {
    id: 11,
    type: "employee",
    employeeCategory: "contract",
    method: "PUT",
    title: "Contract profile updated",
    description:
      "Designation and station assignment were revised for Mark Velasco.",
    actor: "HR Admin",
    employee: "Mark Velasco",
    severity: "info",
    timestamp: "2026-08-02 16:55",
    details: {
      fields: ["Designation", "Station", "Contact"],
      ip: "192.168.1.45",
      module: "Contract of Service",
    },
  },
  {
    id: 12,
    type: "employee",
    employeeCategory: "contract",
    method: "DELETE",
    title: "Contract ended",
    description:
      "Contract of Service ended for Pauline Reyes and was archived.",
    actor: "System",
    employee: "Pauline Reyes",
    severity: "warning",
    timestamp: "2026-07-30 18:00",
    details: {
      fields: ["Contract Status", "Reason for Separation"],
      ip: "Internal",
      module: "Contract of Service",
    },
  },
];

const PAGE_SIZE = 6;

function getLogIcon(log) {
  if (log.type === "employee") {
    if (log.employeeCategory === "contract") {
      if (log.method === "POST") return FileSignature;
      if (log.method === "DELETE") return UserMinus;
      return Briefcase;
    }
    if (log.method === "POST") return UserPlus;
    if (log.method === "DELETE") return UserMinus;
    return UserCog;
  }

  const title = log.title.toLowerCase();
  if (title.includes("backup")) return DatabaseBackup;
  if (title.includes("restore")) return RotateCcw;
  if (title.includes("login") || title.includes("logged in")) return LogIn;
  if (title.includes("password")) return KeyRound;
  return Server;
}

const CATEGORY_LABELS = {
  official: "Official",
  contract: "Contract of Service",
};

function relativeTime(ts) {
  const now = new Date("2026-08-04T12:00:00");
  const date = new Date(ts);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatGroupLabel(dateStr) {
  const date = new Date(dateStr);
  const today = new Date("2026-08-04T12:00:00");
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(date, today)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";

  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTimestamp(ts) {
  const date = new Date(ts);
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function groupByDate(logs) {
  const groups = [];
  let currentLabel = null;

  logs
    .slice()
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .forEach((log) => {
      const label = formatGroupLabel(log.timestamp);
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
  const rows = logs.map((log) => [
    log.id,
    log.type,
    log.employeeCategory || "Not specified",
    log.method || "Not specified",
    `"${log.title}"`,
    `"${log.description}"`,
    `"${log.actor}"`,
    log.employee ? `"${log.employee}"` : "Not specified",
    log.severity,
    log.timestamp,
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `history-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function SummaryCards({ logs }) {
  const total = logs.length;
  const infoCount = logs.filter((l) => l.severity === "info").length;
  const successCount = logs.filter((l) => l.severity === "success").length;
  const warningCount = logs.filter((l) => l.severity === "warning").length;

  const cards = [
    { label: "Total Events", value: total, icon: Activity, color: "primary" },
    { label: "Informational", value: infoCount, icon: Server, color: "info" },
    {
      label: "Success",
      value: successCount,
      icon: ShieldCheck,
      color: "success",
    },
    {
      label: "Warnings",
      value: warningCount,
      icon: AlertTriangle,
      color: "warning",
    },
  ];

  return (
    <div className="history-summary">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className={`history-summary-card history-summary-${card.color}`}
          >
            <div className="history-summary-icon">
              <Icon size={20} />
            </div>
            <div className="history-summary-content">
              <span className="history-summary-value">{card.value}</span>
              <span className="history-summary-label">{card.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LogEntry({ log }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = getLogIcon(log);

  return (
    <div className="history-entry">
      <div className="history-timeline-track">
        <div className={`history-dot history-dot-${log.severity}`}>
          <Icon size={14} />
        </div>
        <div className="history-line" />
      </div>

      <div
        className={`history-entry-card history-entry-${log.severity} ${expanded ? "history-entry-expanded" : ""}`}
      >
        <button
          type="button"
          className="history-entry-toggle"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
        >
          <div className="history-entry-main">
            <div className="history-entry-header">
              <h3 className="history-entry-title">{log.title}</h3>
              <span className="history-entry-time" title={log.timestamp}>
                {relativeTime(log.timestamp)}
              </span>
            </div>

            <p className="history-entry-desc">{log.description}</p>

            <div className="history-entry-footer">
              <span className="history-entry-actor">
                {log.employee ? (
                  <>
                    <strong>{log.actor}</strong>
                    <span className="history-arrow">&rarr;</span>
                    <span>{log.employee}</span>
                  </>
                ) : (
                  <strong>{log.actor}</strong>
                )}
              </span>

              <div className="history-entry-meta">
                {log.employeeCategory && (
                  <span
                    className={`history-badge history-badge-category history-badge-${log.employeeCategory}`}
                  >
                    {CATEGORY_LABELS[log.employeeCategory]}
                  </span>
                )}
                {log.method && (
                  <span
                    className={`history-badge history-badge-${log.method.toLowerCase()}`}
                  >
                    {log.method}
                  </span>
                )}
                <span className="history-expand-icon">
                  {expanded ? (
                    <ChevronUp size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </span>
              </div>
            </div>
          </div>
        </button>

        {expanded && (
          <div className="history-entry-details">
            <div className="history-detail-grid">
              <div className="history-detail-item">
                <span className="history-detail-label">Timestamp</span>
                <span className="history-detail-value">{log.timestamp}</span>
              </div>
              <div className="history-detail-item">
                <span className="history-detail-label">Module</span>
                <span className="history-detail-value">
                  {log.details?.module || <NotSpecified />}
                </span>
              </div>
              <div className="history-detail-item">
                <span className="history-detail-label">IP Address</span>
                <span className="history-detail-value">
                  {log.details?.ip || <NotSpecified />}
                </span>
              </div>
              {log.details?.device && (
                <div className="history-detail-item">
                  <span className="history-detail-label">Device</span>
                  <span className="history-detail-value">
                    {log.details.device}
                  </span>
                </div>
              )}
              {log.details?.fields && log.details.fields.length > 0 && (
                <div className="history-detail-item history-detail-full">
                  <span className="history-detail-label">Affected Fields</span>
                  <div className="history-detail-tags">
                    {log.details.fields.map((field) => (
                      <span key={field} className="history-detail-tag">
                        {field}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LogFeed({ logs, emptyText }) {
  const groups = groupByDate(logs);

  if (groups.length === 0) {
    return (
      <div className="history-empty">
        <div className="history-empty-icon">
          <Search size={48} strokeWidth={1.2} />
        </div>
        <h3 className="history-empty-title">No results found</h3>
        <p className="history-empty-text">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="history-feed">
      {groups.map((group) => (
        <div key={group.label} className="history-group">
          <div className="history-group-header">
            <span className="history-group-label">{group.label}</span>
            <span className="history-group-count">
              {group.items.length} events
            </span>
          </div>

          <div className="history-timeline">
            {group.items.map((log) => (
              <LogEntry key={log.id} log={log} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function History() {
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [activeSubTab, setActiveSubTab] = useState("official");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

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
    let result = historyLogs;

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

    return result;
  }, [activeTab, activeSubTab, severityFilter, matchesSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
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

      <div className="history-page">
        <div className="history-header">
          <div className="history-header-text">
            <p className="history-eyebrow">Audit & Monitoring Center</p>
            <h1 className="history-title">History Logs</h1>
            <p className="history-description">
              Track all system activity and employee changes in one place.
            </p>
          </div>

          <div className="history-actions">
            <button
              type="button"
              className="history-btn history-btn-outline"
              onClick={() => exportToCSV(filteredLogs)}
              title="Export filtered logs to CSV"
            >
              <Download size={15} />
              Export
            </button>
            <button type="button" className="history-btn history-btn-outline">
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
        </div>

        <SummaryCards logs={historyLogs} />

        <div className="history-toolbar">
          <label className="history-search">
            <Search size={15} />
            <input
              type="text"
              value={searchTerm}
              onChange={handleSearchChange}
              placeholder="Search logs... (Ctrl+K)"
            />
            {searchTerm && (
              <button
                type="button"
                className="history-search-clear"
                onClick={() => setSearchTerm("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </label>

          <div className="history-filters">
            <div className="history-filter-group">
              <Filter size={14} />
              <FilterDropdown
                label="Severity"
                value={severityFilter === "all" ? "" : severityFilter}
                onChange={(val) => handleSeverityChange(val || "all")}
                options={[
                  { value: "all", label: "All Severity" },
                  { value: "info", label: "Info" },
                  { value: "success", label: "Success" },
                  { value: "warning", label: "Warning" },
                ]}
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className="history-btn history-btn-ghost"
                onClick={clearFilters}
              >
                <X size={14} />
                Clear filters
              </button>
            )}
          </div>

          <HistoryTabs
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            activeSubTab={activeSubTab}
            setActiveSubTab={handleSubTabChange}
            counts={{
              all: historyLogs.length,
              system: historyLogs.filter((l) => l.type === "system").length,
              employee: historyLogs.filter((l) => l.type === "employee").length,
              official: historyLogs.filter(
                (l) =>
                  l.type === "employee" && l.employeeCategory === "official",
              ).length,
              contract: historyLogs.filter(
                (l) =>
                  l.type === "employee" && l.employeeCategory === "contract",
              ).length,
            }}
          />
        </div>

        <div className="history-results-info">
          <span className="history-results-count">
            {filteredLogs.length}{" "}
            {filteredLogs.length === 1 ? "result" : "results"}
          </span>
        </div>

        <LogFeed logs={paginatedLogs} emptyText={emptyText} />

        {totalPages > 1 && (
          <div className="history-pagination">
            <button
              type="button"
              className="history-page-btn"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}
            >
              <ChevronLeft size={16} />
            </button>

            <div className="history-page-numbers">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                (page) => (
                  <button
                    key={page}
                    type="button"
                    className={`history-page-num ${page === currentPage ? "active" : ""}`}
                    onClick={() => setCurrentPage(page)}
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
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
