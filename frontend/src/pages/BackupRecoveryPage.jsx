import { useMemo, useState } from "react";
import {
  RotateCw,
  Plus,
  Trash2,
  ArchiveRestore,
  Inbox,
  History,
} from "lucide-react";
import { Helmet } from "react-helmet-async";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import { showCreate, showDelete, showSuccess } from "../utils/toast";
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

// Absolute timestamp for the cell tooltip / title attribute.
function formatStamp(timestamp) {
  return new Date(timestamp).toLocaleString();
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
      const id = `BKP-${String(backupCounter).padStart(3, "0")}`;
      setBackups((prev) => [
        {
          id,
          creator: "Admin",
          createdAt: Date.now(),
          size: Math.round((1 + Math.random() * 2) * 10) / 10,
          status: "completed",
        },
        ...prev,
      ]);
      setCreating(false);
      showCreate(`Backup ${id} created.`, { key: "backup-create" });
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
      subject: backup.id,
      message:
        "This snapshot will be permanently removed. You will no longer be able to restore this exact state.",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: () => {
        setBackups((prev) => prev.filter((b) => b.id !== backup.id));
        setConfirmState(null);
        showDelete(`Backup ${backup.id} deleted.`, { key: "backup-delete" });
      },
    });

  const requestRestore = (backup) =>
    setConfirmState({
      title: "Restore system from backup?",
      subject: backup.id,
      message:
        "Current system data will be replaced with the state saved in this backup. Any changes made after the backup was taken will be lost.",
      confirmLabel: "Restore",
      danger: true,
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
        showSuccess(`System restored from ${backup.id}.`, {
          key: "backup-restore",
        });
      },
    });

  return (
    <>
      <Helmet>
        <title>Backup & Restore | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="settings-content-card backup-page">

        {/* ── Page header ─────────────────────────────────────────── */}

        <div className="backup-page-header">

          <div className="backup-page-header-text">
            <h2 className="settings-content-title">Backup &amp; Restore</h2>
            <p className="settings-content-description">
              Create, restore and manage system backups of HRIS data.
            </p>
          </div>

          <button
            type="button"
            className="settings-save-btn backup-create-btn"
            onClick={handleCreateBackup}
            disabled={creating}
          >
            <Plus size={16} />
            {creating ? "Creating…" : "Create Backup"}
          </button>

        </div>

        {/* ── Backup overview ─────────────────────────────────────── */}

        <div className="backup-overview" role="group" aria-label="Backup overview">

          <div className="backup-overview-item">
            <span className="backup-overview-label">Total backups</span>
            <span className="backup-overview-value">{stats.total}</span>
          </div>

          <div className="backup-overview-item">
            <span className="backup-overview-label">Last successful backup</span>
            <span className="backup-overview-value">{stats.lastBackup}</span>
          </div>

          <div className="backup-overview-item">
            <span className="backup-overview-label">Storage used</span>
            <span className="backup-overview-value">{stats.storage}</span>
          </div>

        </div>

        {/* ── Backup management (primary) ─────────────────────────── */}

        <section className="backup-section" aria-label="Backup management">

          <header className="backup-section-header">
            <div className="backup-section-heading">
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
              <RotateCw size={16} className={refreshing ? "spin" : undefined} />
            </button>
          </header>

          <div className="backup-table-wrapper">

            <table className="backup-table">

              <thead>
                <tr>
                  <th>ID</th>
                  <th>Created by</th>
                  <th>Created</th>
                  <th className="backup-col-num">Size</th>
                  <th>Status</th>
                  <th className="backup-col-actions" aria-label="Actions"></th>
                </tr>
              </thead>

              <tbody>

                {backups.length === 0 && (
                  <tr>
                    <td colSpan={6} className="backup-empty">
                      <EmptyState
                        icon={Inbox}
                        title="No backups yet."
                        description="Use Create Backup above to snapshot the current system data."
                        compact
                      />
                    </td>
                  </tr>
                )}

                {backups.map((backup) => (
                  <tr key={backup.id}>
                    <td className="backup-id-cell">{backup.id}</td>
                    <td>{backup.creator}</td>
                    <td title={formatStamp(backup.createdAt)}>
                      {formatRelativeTime(backup.createdAt)}
                    </td>
                    <td className="backup-col-num">{formatSize(backup.size)}</td>
                    <td>
                      <span className="status-pill status-success">
                        Completed
                      </span>
                    </td>
                    <td className="backup-col-actions">
                      <div className="backup-actions">

                        <button
                          type="button"
                          className="backup-action-btn restore"
                          title={`Restore ${backup.id}`}
                          aria-label={`Restore ${backup.id}`}
                          onClick={() => requestRestore(backup)}
                        >
                          <ArchiveRestore size={15} />
                        </button>

                        <button
                          type="button"
                          className="backup-action-btn delete"
                          title={`Delete ${backup.id}`}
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

        </section>

        {/* ── Restore logs (secondary) ────────────────────────────── */}

        <section className="backup-section backup-section-secondary" aria-label="Restore logs">

          <header className="backup-section-header">
            <div className="backup-section-heading">
              <h3>Restore Logs</h3>
              <p>History of restore operations performed on this system.</p>
            </div>
          </header>

          {restoreLogs.length === 0 ? (

            <div className="backup-restore-empty">
              <EmptyState
                icon={History}
                title="No restore operations recorded."
                description="Restores performed here will appear in this log."
                compact
              />
            </div>

          ) : (

            <div className="backup-table-wrapper">

              <table className="backup-table">

                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Backup</th>
                    <th>Performed</th>
                    <th>Type</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  {restoreLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="backup-id-cell">{log.id}</td>
                      <td>{log.backupId}</td>
                      <td title={formatStamp(log.timestamp)}>
                        {formatRelativeTime(log.timestamp)}
                      </td>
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

          )}

        </section>

      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        subject={confirmState?.subject}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </>
  );
}
