import { useMemo, useState } from "react";
import {
  DatabaseBackup,
  History,
  RotateCw,
  Plus,
  Trash2,
  ArchiveRestore,
  Inbox,
} from "lucide-react";
import { Helmet } from "react-helmet-async";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import "../styles/pages/BackupRecovery.css";

const initialBackups = [
  { id: "BKP-001", creator: "Admin", createdAt: Date.now() - 1000 * 60 * 60 * 26, size: 1.3, status: "completed" },
];

let backupCounter = 1;
let logCounter = 0;

function formatRelativeTime(timestamp) {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatSize(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} gb` : `${mb.toFixed(1)} mb`;
}

export default function BackupRecoveryPage() {

  const [backups, setBackups] = useState(initialBackups);
  const [restoreLogs, setRestoreLogs] = useState([]);
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [confirmState, setConfirmState] = useState(null);

  const stats = useMemo(() => {
    const totalSize = backups.reduce((sum, b) => sum + b.size, 0);
    const last = backups.reduce(
      (latest, b) => (b.createdAt > latest ? b.createdAt : latest),
      0
    );
    return {
      total: backups.length,
      lastBackup: last ? formatRelativeTime(last) : "Never",
      storage: formatSize(totalSize),
    };
  }, [backups]);

  const handleCreateBackup = () => {
    if (creating) return;
    setCreating(true);

    setTimeout(() => {
      backupCounter += 1;
      setBackups((prev) => [
        {
          id: `BKP-${String(backupCounter).padStart(3, "0")}`,
          creator: "Admin",
          createdAt: Date.now(),
          size: Math.round((1 + Math.random() * 2) * 10) / 10,
          status: "completed",
        },
        ...prev,
      ]);
      setCreating(false);
    }, 1200);
  };

  const handleRefresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 700);
  };

  const requestDelete = (backup) =>
    setConfirmState({
      title: "Delete backup?",
      message: `Backup ${backup.id} will be permanently removed. This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
      onConfirm: () => {
        setBackups((prev) => prev.filter((b) => b.id !== backup.id));
        setConfirmState(null);
      },
    });

  const requestRestore = (backup) =>
    setConfirmState({
      title: "Restore from backup?",
      message: `System data will be restored to the state saved in ${backup.id}.`,
      confirmLabel: "Restore",
      danger: false,
      busyRestoreId: backup.id,
      onConfirm: () => {
        logCounter += 1;
        setRestoreLogs((prev) => [
          {
            id: `RST-${String(logCounter).padStart(3, "0")}`,
            backupId: backup.id,
            timestamp: Date.now(),
            type: "Full restore",
            status: "success",
          },
          ...prev,
        ]);
        setConfirmState(null);
      },
    });

  return (
    <>
      <Helmet>
        <title>Backup & Recovery | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="page-shell">

        <div className="backup-page-header">

          <div>
            <h2 className="page-title">Backup &amp; Recovery</h2>
            <p className="page-description">
              Create, restore and manage system backups.
            </p>
          </div>

          <button
            type="button"
            className="backup-create-btn"
            onClick={handleCreateBackup}
            disabled={creating}
          >
            <Plus size={16} className={creating ? "spin" : undefined} />
            {creating ? "Creating…" : "Create Backup"}
          </button>

        </div>

        <div className="backup-stats-row">

          <div className="backup-stat-chip">
            <span className="backup-stat-label">Total Backups</span>
            <span className="backup-stat-value">{stats.total}</span>
          </div>

          <div className="backup-stat-chip">
            <span className="backup-stat-label">Last Backup</span>
            <span className="backup-stat-value">{stats.lastBackup}</span>
          </div>

          <div className="backup-stat-chip">
            <span className="backup-stat-label">Storage Used</span>
            <span className="backup-stat-value">{stats.storage}</span>
          </div>

        </div>

        <div className="backup-grid">

          {/* ==========================================
              BACKUPS CARD
          ========================================== */}

          <div className="backup-card">

            <div className="backup-card-header">

              <div className="backup-card-icon">
                <DatabaseBackup size={20} />
              </div>

              <div className="backup-card-heading">
                <h3>Backups</h3>
                <p>Saved snapshots of system data.</p>
              </div>

              <button
                type="button"
                className="backup-icon-btn"
                title="Refresh"
                aria-label="Refresh backups"
                onClick={handleRefresh}
              >
                <RotateCw size={17} className={refreshing ? "spin" : undefined} />
              </button>

            </div>

            <div className="backup-table-wrapper">

              <table className="backup-table">

                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Created By</th>
                    <th>Date</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>

                <tbody>

                  {backups.length === 0 && (
                    <tr>
                      <td colSpan={6} className="backup-empty">
                        <EmptyState
                          icon={Inbox}
                          title="No backups yet. Create one to get started."
                          compact
                        />
                      </td>
                    </tr>
                  )}

                  {backups.map((backup) => (
                    <tr key={backup.id}>
                      <td className="backup-id-cell">{backup.id}</td>
                      <td>{backup.creator}</td>
                      <td>{formatRelativeTime(backup.createdAt)}</td>
                      <td>{formatSize(backup.size)}</td>
                      <td>
                        <span className="status-pill status-success">
                          Completed
                        </span>
                      </td>
                      <td>
                        <div className="backup-actions">

                          <button
                            type="button"
                            className="backup-action-btn restore"
                            title="Restore"
                            aria-label={`Restore ${backup.id}`}
                            onClick={() => requestRestore(backup)}
                          >
                            <ArchiveRestore size={15} />
                          </button>

                          <button
                            type="button"
                            className="backup-action-btn delete"
                            title="Delete"
                            aria-label={`Delete ${backup.id}`}
                            onClick={() => requestDelete(backup)}
                          >
                            <Trash2 size={15} />
                          </button>

                        </div>
                      </td>
                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

          </div>

          {/* ==========================================
              RESTORE LOGS CARD
          ========================================== */}

          <div className="backup-card">

            <div className="backup-card-header">

              <div className="backup-card-icon">
                <History size={20} />
              </div>

              <div className="backup-card-heading">
                <h3>Restore Logs</h3>
                <p>History of restore operations.</p>
              </div>

            </div>

            <div className="backup-table-wrapper">

              <table className="backup-table">

                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Backup</th>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  {restoreLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="backup-empty">
                        <EmptyState
                          icon={History}
                          title="No restore logs available."
                          compact
                        />
                      </td>
                    </tr>
                  )}

                  {restoreLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="backup-id-cell">{log.id}</td>
                      <td>{log.backupId}</td>
                      <td>{formatRelativeTime(log.timestamp)}</td>
                      <td>{log.type}</td>
                      <td>
                        <span className="status-pill status-success">
                          Success
                        </span>
                      </td>
                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

          </div>

        </div>

      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </>
  );
}
