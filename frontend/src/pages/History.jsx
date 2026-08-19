import { useMemo, useState } from "react";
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
} from "lucide-react";

import HistoryTabs from "../components/HistoryTabs";
import "../styles/pages/History.css";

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

  return date.toLocaleDateString(undefined, {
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

function LogFeed({ logs, emptyText }) {
  const groups = groupByDate(logs);

  if (groups.length === 0) {
    return (
      <div className="history-empty">
        <Search size={40} strokeWidth={1.5} />
        <p>{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="history-feed">
      {groups.map((group) => (
        <div key={group.label} className="history-group">
          <div className="history-group-header">
            <span className="history-group-label">{group.label}</span>
            <span className="history-group-count">{group.items.length} events</span>
          </div>

          <div className="history-timeline">
            {group.items.map((log, index) => {
              const Icon = getLogIcon(log);
              const isLast = index === group.items.length - 1;

              return (
                <div key={log.id} className="history-entry">
                  <div className="history-timeline-track">
                    <div className={`history-dot history-dot-${log.severity}`}>
                      <Icon size={14} />
                    </div>
                    {!isLast && <div className="history-line" />}
                  </div>

                  <div className={`history-entry-card history-entry-${log.severity}`}>
                    <div className="history-entry-header">
                      <h3 className="history-entry-title">{log.title}</h3>
                      <span className="history-entry-time">
                        {formatTimestamp(log.timestamp)}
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

                      {log.method && (
                        <span className={`history-badge history-badge-${log.method.toLowerCase()}`}>
                          {log.method}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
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
            <button type="button" className="history-btn history-btn-outline">
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
        </div>

        <div className="history-toolbar">
          <label className="history-search">
            <Search size={15} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search logs..."
            />
          </label>

          <HistoryTabs
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            counts={{ system: systemLogs.length, employee: employeeLogs.length }}
          />
        </div>

        <LogFeed logs={activeLogs} emptyText={activeEmptyText} />
      </div>
    </>
  );
}
