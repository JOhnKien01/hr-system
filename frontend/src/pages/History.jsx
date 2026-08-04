import { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
  Clock3,
  DatabaseBackup,
  Download,
  Filter,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import "../styles/pages/History.css";

const historyLogs = [
  {
    id: 1,
    title: "Employee profile updated",
    description: "Contact details and job title were revised for Maria Santos.",
    actor: "HR Admin",
    employee: "Maria Santos",
    category: "Employee Update",
    severity: "info",
    timestamp: "2026-08-04 09:15",
  },
  {
    id: 2,
    title: "Promotion approved",
    description: "A salary grade adjustment was approved for James Rivera.",
    actor: "Department Head",
    employee: "James Rivera",
    category: "Promotion",
    severity: "success",
    timestamp: "2026-08-03 16:40",
  },
  {
    id: 3,
    title: "Password reset requested",
    description: "A secure password reset was initiated for a user account.",
    actor: "System",
    employee: "Security",
    category: "Access",
    severity: "warning",
    timestamp: "2026-08-03 12:05",
  },
  {
    id: 4,
    title: "Backup completed",
    description: "A full backup of HR records was completed successfully.",
    actor: "System",
    employee: "System",
    category: "System Action",
    severity: "success",
    timestamp: "2026-08-02 22:10",
  },
  {
    id: 5,
    title: "Employee record added",
    description: "A new employee was added to the directory and assigned a role.",
    actor: "HR Admin",
    employee: "Cynthia Gomez",
    category: "Employee Update",
    severity: "info",
    timestamp: "2026-08-02 08:30",
  },
  {
    id: 6,
    title: "Restore log generated",
    description: "A historical restore action was logged after a recovery request.",
    actor: "Administrator",
    employee: "Backup Vault",
    category: "Recovery",
    severity: "warning",
    timestamp: "2026-08-01 18:20",
  },
];

export default function History() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");

  const categories = ["All", ...new Set(historyLogs.map((log) => log.category))];

  const filteredLogs = useMemo(() => {
    return historyLogs.filter((log) => {
      const haystack = `${log.title} ${log.description} ${log.actor} ${log.employee}`.toLowerCase();
      const matchesSearch = haystack.includes(searchTerm.toLowerCase());
      const matchesCategory = selectedCategory === "All" || log.category === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [searchTerm, selectedCategory]);

  const summaryCards = [
    {
      label: "Total logs",
      value: historyLogs.length,
      icon: Clock3,
    },
    {
      label: "Active users",
      value: new Set(historyLogs.map((log) => log.actor)).size,
      icon: UserRound,
    },
    {
      label: "Secure actions",
      value: historyLogs.filter((log) => log.severity !== "warning").length,
      icon: ShieldCheck,
    },
    {
      label: "Backup events",
      value: historyLogs.filter((log) => log.category === "System Action" || log.category === "Recovery").length,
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
            <h1 className="history-title">History Logs</h1>
            <p className="history-description">
              Track past events, system actions, and employee changes with one shared timeline.
            </p>
          </div>

          <div className="history-actions">
            <button type="button" className="history-action-btn">
              <Download size={16} />
              Export
            </button>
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
                  <Icon size={18} />
                </div>
                <div>
                  <p className="history-metric-value">{card.value}</p>
                  <p className="history-metric-label">{card.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="history-toolbar">
          <label className="history-search">
            <Search size={16} />
            <input
              type="text"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search logs, users, or actions"
            />
          </label>

          <label className="history-filter">
            <Filter size={16} />
            <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="history-content-grid">
          <section className="history-card history-feed">
            <div className="history-card-header">
              <div>
                <h2>Recent activity</h2>
                <p>Past events, system actions, and user changes with timestamps.</p>
              </div>
              <span className="history-chip">Live feed</span>
            </div>

            <div className="history-list">
              {filteredLogs.length > 0 ? (
                filteredLogs.map((log) => (
                  <article key={log.id} className="history-item">
                    <div className="history-item-main">
                      <div className="history-item-top">
                        <span className={`history-badge history-badge-${log.severity}`}>{log.category}</span>
                        <span className="history-time">{log.timestamp}</span>
                      </div>
                      <h3>{log.title}</h3>
                      <p>{log.description}</p>
                    </div>

                    <div className="history-item-meta">
                      <span>
                        <UserRound size={14} />
                        {log.actor}
                      </span>
                      <span>{log.employee}</span>
                    </div>
                  </article>
                ))
              ) : (
                <div className="history-empty">
                  <p>No matching history entries found.</p>
                </div>
              )}
            </div>
          </section>

          <aside className="history-side-panel">
            <div className="history-card">
              <div className="history-card-header compact">
                <div>
                  <h2>Highlights</h2>
                  <p>Quick insights from recent activity.</p>
                </div>
              </div>

              <ul className="history-highlights">
                <li>
                  <strong>Most active actor</strong>
                  <span>HR Admin</span>
                </li>
                <li>
                  <strong>Recent recovery action</strong>
                  <span>Backup restore logged</span>
                </li>
                <li>
                  <strong>System health</strong>
                  <span>Stable with 4 monitored events</span>
                </li>
              </ul>
            </div>

            <div className="history-card">
              <div className="history-card-header compact">
                <div>
                  <h2>Special features</h2>
                  <p>Built-in tools for admins.</p>
                </div>
              </div>

              <div className="history-feature-list">
                <div className="history-feature-item">
                  <span className="history-feature-icon">✓</span>
                  <p>Search and filter logs by action type or user.</p>
                </div>
                <div className="history-feature-item">
                  <span className="history-feature-icon">✓</span>
                  <p>Timeline view with visual badges for important events.</p>
                </div>
                <div className="history-feature-item">
                  <span className="history-feature-icon">✓</span>
                  <p>Summary metrics for faster audit review.</p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}