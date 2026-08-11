import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
  Clock3,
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
} from "lucide-react";

import HistoryTabs from "../components/HistoryTabs";
import "../styles/pages/History.css";

// type: "system" | "employee"
const historyLogs = [
  {
    id: 1,
    type: "employee",
    method: "PUT",
    title: "Employee profile updated",
    description: "Contact details and job title were revised for Maria Santos.",
    actor: "HR Admin",
    employee: "Maria Santos",
    severity: "info",
    timestamp: "2026-08-04 09:15",
  },
  {
    id: 2,
    type: "employee",
    method: "PUT",
    title: "Promotion approved",
    description: "A salary grade adjustment was approved for James Rivera.",
    actor: "Department Head",
    employee: "James Rivera",
    severity: "success",
    timestamp: "2026-08-03 16:40",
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
  },
  {
    id: 5,
    type: "employee",
    method: "POST",
    title: "Employee record added",
    description: "A new employee was added to the directory and assigned a role.",
    actor: "HR Admin",
    employee: "Cynthia Gomez",
    severity: "info",
    timestamp: "2026-08-02 08:30",
  },
  {
    id: 6,
    type: "system",
    method: null,
    title: "Restore log generated",
    description: "A historical restore action was logged after a recovery request.",
    actor: "Administrator",
    severity: "warning",
    timestamp: "2026-08-01 18:20",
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
  },
  {
    id: 8,
    type: "employee",
    method: "DELETE",
    title: "Employee record removed",
    description: "An employee record was soft-deleted from the directory.",
    actor: "HR Admin",
    employee: "Peter Alcaraz",
    severity: "warning",
    timestamp: "2026-07-31 14:02",
  },
];

const METHOD_COLORS = {
  POST: "success",
  PUT: "info",
  DELETE: "danger",
};

// Picks one big friendly icon per log, based on method (employee logs)
// or keywords in the title (system logs).
function getLogIcon(log) {
  if (log.type === "employee") {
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

function formatGroupLabel(dateStr) {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(date, today)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";

  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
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

function LogFeed({ logs, emptyText }) {
  const groups = groupByDate(logs);

  if (groups.length === 0) {
    return (
      <div className="history-empty">
        <p>{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="history-groups">
      {groups.map((group) => (
        <div key={group.label} className="history-group">
          <p className="history-group-label">{group.label}</p>
          <div className="history-list">
            {group.items.map((log) => {
              const Icon = getLogIcon(log);

              return (
                <article key={log.id} className={`history-item history-item-${log.severity}`}>
                  <div className={`history-item-icon history-icon-${log.severity}`}>
                    <Icon size={22} />
                  </div>

                  <div className="history-item-body">
                    <div className="history-item-top">
                      <h3>{log.title}</h3>
                      <span className="history-time">{log.timestamp.split(" ")[1]}</span>
                    </div>

                    <p className="history-item-desc">{log.description}</p>

                    <div className="history-item-meta">
                      <span className="history-meta-who">
                        <strong>{log.actor}</strong>
                        {log.employee && (
                          <>
                            <span className="history-meta-arrow">→</span>
                            {log.employee}
                          </>
                        )}
                      </span>

                      {log.method && (
                        <span className={`history-method-badge history-method-${METHOD_COLORS[log.method]}`}>
                          {log.method}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function History() {
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("system");

  const matchesSearch = (log) => {
    const haystack = `${log.title} ${log.description} ${log.actor} ${log.employee || ""}`.toLowerCase();
    return haystack.includes(searchTerm.toLowerCase());
  };

  const systemLogs = useMemo(
    () => historyLogs.filter((log) => log.type === "system").filter(matchesSearch),
    [searchTerm]
  );

  const employeeLogs = useMemo(
    () => historyLogs.filter((log) => log.type === "employee").filter(matchesSearch),
    [searchTerm]
  );

  const activeLogs = activeTab === "system" ? systemLogs : employeeLogs;
  const activeEmptyText =
    activeTab === "system"
      ? "No system activity matches your search."
      : "No employee changes match your search.";

  const summaryCards = [
    { label: "Total logs", value: historyLogs.length, icon: Clock3 },
    { label: "System events", value: historyLogs.filter((l) => l.type === "system").length, icon: Server },
    { label: "Employee changes", value: historyLogs.filter((l) => l.type === "employee").length, icon: UsersRound },
    {
      label: "Backup events",
      value: historyLogs.filter(
        (l) => l.title.toLowerCase().includes("backup") || l.title.toLowerCase().includes("restore")
      ).length,
      icon: DatabaseBackup,
    },
  ];

  return (
    <>
      <Helmet>
        <title>History Logs | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="history-page">
        <div className="history-header">
          <div>
            <p className="history-eyebrow">Audit & monitoring center</p>
            <h1 className="history-title">History logs</h1>
            <p className="history-description">
              See what happened, who did it, and when — all in one place.
            </p>
          </div>

          <div className="history-actions">
            <button type="button" className="history-action-btn history-action-btn-primary">
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>
        </div>

        <div className="history-summary-grid">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="history-metric-card">
                <div className="history-metric-icon">
                  <Icon size={20} />
                </div>
                <div>
                  <p className="history-metric-value">{card.value}</p>
                  <p className="history-metric-label">{card.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        <label className="history-search history-search-full">
          <Search size={16} />
          <input
            type="text"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search across all logs"
          />
        </label>

        <HistoryTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          counts={{ system: systemLogs.length, employee: employeeLogs.length }}
        />

        <section className="history-card">
          <LogFeed logs={activeLogs} emptyText={activeEmptyText} />
        </section>
      </div>
    </>
  );
}