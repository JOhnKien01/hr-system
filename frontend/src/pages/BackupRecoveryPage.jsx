import { useEffect, useMemo, useRef, useState } from "react";
import useContextMenuDismiss from "../hooks/useContextMenuDismiss";
import {
  RotateCw,
  Plus,
  Trash2,
  ArchiveRestore,
  Inbox,
  History,
  Upload,
  Check,
  Download,
  Database,
  FileDown,
  FileUp,
  Info,
  Clock,
} from "lucide-react";
import { Helmet } from "react-helmet-async";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SecurityPasscodeConfirmDialog from "../components/auth/SecurityPasscodeConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import { SettingsPageHeader } from "../components/settings/SettingsBlocks";
import { showCreate, showDelete, showError, showInfo, showSuccess } from "../utils/toast";
import { listBackups, createBackup, deleteBackup, deleteBackups, restoreLocalBackup, exportBackupFile, importBackupFile, getCloudStatus, connectCloud, disconnectCloud, listCloudBackups, uploadCloudBackup, deleteCloudBackup, deleteCloudBackups, retrieveCloudBackup, retrieveCloudBackups, getBackupSchedule, saveBackupSchedule } from "../api/backupApi";
import "../styles/pages/BackupRecovery.css";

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

function formatStamp(timestamp) {
  return new Date(timestamp).toLocaleString();
}

function formatSize(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} gb` : `${mb.toFixed(1)} mb`;
}

function normalizeBackup(b) {
  const created = b.createdAt ? new Date(b.createdAt).getTime() : Date.now();
  const sizeMb = typeof b.size === "number" ? b.size / (1024 * 1024) : 0;
  return {
    id: b.id,
    creator: b.auto ? "Auto" : "Admin",
    createdAt: created,
    size: sizeMb || 0.1,
    status: "completed",
  };
}

// Cloud uploads are plain MySQL dump files (`.sql`). Older uploads are
// `.sql.gz.enc` files made with the old computer key (retrieve on the same
// computer only) or `.hrisbackup` files that needed the removed File key.
const DEFAULT_SCHEDULE = {
  enabled: false,
  time: "02:00",
  uploadCloud: false,
  keepLocal: 14,
  keepCloud: 14,
};

const CLOUD_BACKUP_EXT = /\.(hrisbackup|sql\.gz\.enc|sql)$/i;

function mapCloudFiles(files) {
  return files.map((f) => {
    const name = String(f.name || "");
    const legacy = /\.sql\.gz\.enc$/i.test(name);
    const legacyTransfer = /\.hrisbackup$/i.test(name);
    const plainDump = /\.sql$/i.test(name);
    return {
      id: f.id,
      label: name.replace(CLOUD_BACKUP_EXT, "") || f.id,
      createdAt: f.createdTime ? new Date(f.createdTime).getTime() : Date.now(),
      size: (Number(f.size) || 0) / (1024 * 1024),
      status: legacyTransfer ? "old format" : legacy ? "legacy" : plainDump ? "sql dump" : "synced",
      legacy,
      legacyTransfer,
      canRetrieve: !legacyTransfer,
    };
  });
}

export default function BackupRecoveryPage() {
  const [backups, setBackups] = useState([]);
  const [restoreLogs, setRestoreLogs] = useState([]);
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("local");
  const [cloudStatus, setCloudStatus] = useState({ configured: false, connected: false });
  const [cloudBackups, setCloudBackups] = useState([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [retrieving, setRetrieving] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [selectedCloudIds, setSelectedCloudIds] = useState(() => new Set());
  const [contextMenu, setContextMenu] = useState(null);
  const contextMenuRef = useRef(null);

  useContextMenuDismiss(Boolean(contextMenu), contextMenuRef, () =>
    setContextMenu(null),
  );
  const cancelButtonRef = useRef(null);
  const createAbortRef = useRef(null);
  const [passcodeState, setPasscodeState] = useState(null);
  const [transferDialog, setTransferDialog] = useState(null);
  const [transferFile, setTransferFile] = useState(null);
  const [transferError, setTransferError] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferAck, setTransferAck] = useState(false);
  const [schedule, setSchedule] = useState(DEFAULT_SCHEDULE);
  const [scheduleLastRun, setScheduleLastRun] = useState(null);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState("");

  // Google answers "invalid_grant" when the stored grant is gone (expired, or
  // access was revoked). Retrying with the same token cannot work, so the panel
  // goes back to "not connected" and the reason is shown once.
  const handleCloudError = (err, fallback) => {
    if (err?.code === "google_reconnect_required") {
      setCloudStatus((previous) => ({ ...previous, connected: false }));
      setCloudBackups([]);
      showError("Google Drive access expired or was revoked. Connect Google Drive again.", {
        key: "cloud-reconnect",
      });
      return;
    }
    showError(err?.message || fallback);
  };

  const loadBackups = async () => {
    setLoading(true);
    try {
      const data = await listBackups();
      setBackups(data.map(normalizeBackup));
    } catch (err) {
      showError(err.message || "Could not load backups.");
    } finally {
      setLoading(false);
    }
  };

  const loadSchedule = async () => {
    setScheduleLoading(true);
    try {
      const data = await getBackupSchedule();
      setSchedule({ ...DEFAULT_SCHEDULE, ...(data?.settings || {}) });
      setScheduleLastRun(data?.lastRun || null);
      setScheduleError("");
    } catch (err) {
      setScheduleError(err.message || "Could not load automatic backup settings.");
    } finally {
      setScheduleLoading(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (scheduleSaving) return;
    setScheduleSaving(true);
    setScheduleError("");
    try {
      const data = await saveBackupSchedule(schedule);
      setSchedule({ ...DEFAULT_SCHEDULE, ...(data?.settings || {}) });
      setScheduleLastRun(data?.lastRun || null);
      showSuccess("Automatic backup settings saved.");
    } catch (err) {
      setScheduleError(err.message || "Could not save automatic backup settings.");
    } finally {
      setScheduleSaving(false);
    }
  };

  useEffect(() => {
    loadBackups();
    loadSchedule();
    (async () => {
      try {
        const status = await getCloudStatus();
        setCloudStatus(status);
      } catch {
        /* ignore */
      }
    })();
    const params = new URLSearchParams(window.location.search);
    if (params.get("drive") === "connected") {
      showSuccess("Google Drive connected.");
    }
  }, []);

  useEffect(() => {
    if (activeTab !== "cloud") return;
    (async () => {
      setCloudLoading(true);
      try {
        const status = await getCloudStatus();
        setCloudStatus(status);
        if (status.connected) {
          const files = await listCloudBackups();
          setCloudBackups(mapCloudFiles(files));
        } else {
          setCloudBackups([]);
        }
      } catch (err) {
        handleCloudError(err, "Could not load cloud backups.");
      } finally {
        setCloudLoading(false);
      }
    })();
  }, [activeTab]);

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

  const handleCreateBackup = async () => {
    if (creating) return;
    const controller = new AbortController();
    createAbortRef.current = controller;
    setCancelling(false);
    setCreating(true);
    try {
      const created = await createBackup(controller.signal);
      if (controller.signal.aborted) return;
      setBackups((prev) => [normalizeBackup(created), ...prev]);
      showCreate(`Backup ${created.id} created.`, { key: "backup-create" });
    } catch (err) {
      if (controller.signal.aborted || err?.name === "AbortError") {
        showInfo("Backup cancelled.");
        return;
      }
      showError(err.message || "Could not create backup.");
    } finally {
      if (createAbortRef.current === controller) createAbortRef.current = null;
      setCreating(false);
      setCancelling(false);
    }
  };

  const handleCancelBackup = () => {
    if (!creating || cancelling) return;
    setCancelling(true);
    createAbortRef.current?.abort();
  };

  // While a backup is running, keep focus on the modal and page scroll locked
  // so other actions cannot start in parallel. Escape cancels the backup.
  useEffect(() => {
    if (!creating) return undefined;
    const previousFocus = document.activeElement;
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        event.preventDefault();
        cancelButtonRef.current?.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        createAbortRef.current?.abort();
        setCancelling(true);
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown, true);
    cancelButtonRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [creating]);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const close = (e) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e?.target)) return;
      setContextMenu(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setContextMenu(null); };
    // Defer attaching so the opening right-click event cannot immediately
    // close the menu.
    const timer = setTimeout(() => {
      document.addEventListener("mousedown", close);
      document.addEventListener("touchstart", close);
    }, 0);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
    };
  }, [contextMenu]);

  const handleContextMenu = (event, backup, kind = "local") => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ backup, kind, x: event.clientX, y: event.clientY });
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    await loadBackups();
    setRefreshing(false);
  };

  const handleConnectCloud = async () => {
    try {
      const { url } = await connectCloud();
      window.location.href = url;
    } catch (err) {
      handleCloudError(err, "Could not connect to Google Drive.");
    }
  };

  const handleDisconnectCloud = async () => {
    try {
      await disconnectCloud();
      setCloudStatus({ configured: cloudStatus.configured, connected: false });
      setCloudBackups([]);
      showSuccess("Google Drive disconnected.");
    } catch (err) {
      showError(err?.message || "Could not disconnect Google Drive.");
    }
  };

  const handleUploadBackup = (id) => openCloudUploadDialog([id]);

  // Every backup action except Upload to cloud first asks for the configured
  // Application Lock (PIN or Security Passcode). The dialog verifies it on the
  // server for feedback, then hands the same value to the request so the
  // backup endpoint re-checks it before doing anything.
  const openPasscodeDialog = (config) => {
    setPasscodeState({
      danger: true,
      hideWarning: false,
      busyLabel: "Working…",
      ...config,
    });
  };

  const rethrowPasscodeErrors = (err, fallback) => {
    if (err?.status === 400 || err?.status === 401 || err?.status === 423) throw err;
    showError(err?.message || fallback);
    throw err;
  };

  const requestDeleteCloud = (file) =>
    openPasscodeDialog({
      title: "Delete cloud backup?",
      bodyText: `Cloud backup ${file.label || file.id} will be permanently removed from Google Drive. This cannot be undone.`,
      names: [file.label || file.id],
      namesLabel: "Cloud backup",
      confirmLabel: "Delete",
      busyLabel: "Deleting…",
      danger: true,
      onConfirm: async (passcode) => {
        setConfirmBusy(true);
        try {
          await deleteCloudBackup(file.id, passcode);
          setCloudBackups((prev) => prev.filter((b) => b.id !== file.id));
          setPasscodeState(null);
          showDelete(`Cloud backup ${file.id} deleted.`, { key: "cloud-delete" });
        } catch (err) {
          if (err?.code === "google_reconnect_required") {
            handleCloudError(err, "Could not delete cloud backup.");
            setPasscodeState(null);
            return;
          }
          rethrowPasscodeErrors(err, "Could not delete cloud backup.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });

  const toggleSelected = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (prev.size === backups.length && backups.length > 0) return new Set();
      return new Set(backups.map((b) => b.id));
    });
  };

  const toggleSelectedCloud = (id) => {
    setSelectedCloudIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllCloud = () => {
    setSelectedCloudIds((prev) => {
      if (prev.size === cloudBackups.length && cloudBackups.length > 0) return new Set();
      return new Set(cloudBackups.map((b) => b.id));
    });
  };

  const handleUploadSelected = () => {
    if (!selectedIds.size) return;
    openCloudUploadDialog([...selectedIds]);
  };

  const handleDeleteSelected = () => {
    if (!selectedIds.size) return;
    const ids = [...selectedIds];
    openPasscodeDialog({
      title: "Delete selected backups?",
      bodyText: `${ids.length} local backup(s) will be permanently removed. This cannot be undone.`,
      names: ids,
      namesLabel: "Selected backups",
      confirmLabel: "Delete",
      busyLabel: "Deleting…",
      danger: true,
      onConfirm: async (passcode) => {
        setConfirmBusy(true);
        try {
          await deleteBackups(ids, passcode);
          setBackups((prev) => prev.filter((b) => !ids.includes(b.id)));
          setSelectedIds(new Set());
          setPasscodeState(null);
          showDelete(`${ids.length} backup(s) deleted.`, { key: "backup-bulk-delete" });
        } catch (err) {
          rethrowPasscodeErrors(err, "Could not delete backups.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleDeleteSelectedCloud = () => {
    if (!selectedCloudIds.size) return;
    const ids = [...selectedCloudIds];
    openPasscodeDialog({
      title: "Delete selected cloud backups?",
      bodyText: `${ids.length} cloud backup(s) will be permanently removed from Google Drive. This cannot be undone.`,
      names: ids,
      namesLabel: "Selected cloud backups",
      confirmLabel: "Delete",
      busyLabel: "Deleting…",
      danger: true,
      onConfirm: async (passcode) => {
        setConfirmBusy(true);
        try {
          await deleteCloudBackups(ids, passcode);
          setCloudBackups((prev) => prev.filter((b) => !selectedCloudIds.has(b.id)));
          setSelectedCloudIds(new Set());
          setPasscodeState(null);
          showDelete(`${ids.length} cloud backup(s) deleted.`, { key: "cloud-bulk-delete" });
        } catch (err) {
          if (err?.code === "google_reconnect_required") {
            handleCloudError(err, "Could not delete cloud backups.");
            setPasscodeState(null);
            return;
          }
          rethrowPasscodeErrors(err, "Could not delete cloud backups.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleRetrieveSelectedCloud = () => {
    if (!selectedCloudIds.size) return;
    const ids = [...selectedCloudIds];
    const selected = ids.map((id) => cloudBackups.find((b) => b.id === id)).filter(Boolean);
    const legacyOnly =
      ids.length > 0 && selected.length === ids.length && selected.every((b) => b.legacy);
    openPasscodeDialog({
      title: "Retrieve selected cloud backups?",
      bodyText: legacyOnly
        ? "These backups were uploaded by an older version and use this computer's key. They are saved as local backups; they do not change the current database yet."
        : "These files are plain MySQL dumps. They are saved as local backups; they do not change the current database yet.",
      names: ids,
      namesLabel: "Selected cloud backups",
      confirmLabel: "Retrieve",
      busyLabel: "Retrieving…",
      danger: false,
      hideWarning: true,
      onConfirm: async (passcode) => {
        setRetrieving(true);
        setConfirmBusy(true);
        try {
          const res = await retrieveCloudBackups(ids, passcode);
          const okCount = (res?.results || []).filter((r) => r.ok).length;
          setPasscodeState(null);
          showSuccess(`Retrieved ${okCount} cloud backup(s) to local.`);
          setSelectedCloudIds(new Set());
          setActiveTab("local");
          await loadBackups();
        } catch (err) {
          if (err?.code === "google_reconnect_required") {
            handleCloudError(err, "Could not retrieve cloud backups.");
            setPasscodeState(null);
            return;
          }
          rethrowPasscodeErrors(err, "Could not retrieve cloud backups.");
        } finally {
          setRetrieving(false);
          setConfirmBusy(false);
        }
      },
    });
  };

  const openExportDialog = (backup) => {
    setTransferDialog({ mode: "export", backup });
    setTransferFile(null);
    setTransferError("");
    setTransferAck(false);
  };

  const openImportDialog = () => {
    setTransferDialog({ mode: "import" });
    setTransferFile(null);
    setTransferError("");
    setTransferAck(false);
  };

  const openCloudUploadDialog = (ids) => {
    setTransferDialog({ mode: "cloud-upload", ids });
    setTransferFile(null);
    setTransferError("");
    setTransferAck(false);
  };

  const closeTransferDialog = () => {
    if (transferBusy) return;
    setTransferDialog(null);
    setTransferError("");
  };

  const handleTransferConfirm = async () => {
    if (!transferDialog || transferBusy) return;
    const mode = transferDialog.mode;
    if (mode === "export" && !transferAck) return;

    if (mode === "import" && !transferFile) {
      setTransferError("Choose a .sql backup file first.");
      return;
    }

    // Export and import are confirmed here, then gated by the Application Lock
    // dialog before any request is sent. Upload to cloud stays unflagged because
    // the automatic upload already sends backups to Drive.
    if (mode === "export") {
      const backup = transferDialog.backup;
      setTransferDialog(null);
      openPasscodeDialog({
        title: "Save backup file?",
        bodyText: `Save ${backup.id} as a plain MySQL dump (.sql) transfer file. This file is not encrypted, so anyone who can open it can read all HR data.`,
        names: [backup.id],
        namesLabel: "Backup",
        confirmLabel: "Create file",
        busyLabel: "Creating file…",
        danger: false,
        hideWarning: true,
        onConfirm: async (passcode) => {
          setConfirmBusy(true);
          try {
            const blob = await exportBackupFile(backup.id, passcode);
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${backup.id}.sql`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setPasscodeState(null);
            showSuccess(`Backup file for ${backup.id} saved.`);
          } catch (err) {
            rethrowPasscodeErrors(err, "Could not create the backup file.");
          } finally {
            setConfirmBusy(false);
          }
        },
      });
      return;
    }

    if (mode === "import") {
      const file = transferFile;
      setTransferDialog(null);
      openPasscodeDialog({
        title: "Restore from this file?",
        bodyText:
          "The current database is replaced after a safety backup is created. The backup carries its own user accounts, so you will sign in again with the account from the backup. This cannot be undone.",
        names: [file.name],
        namesLabel: "Backup file",
        confirmLabel: "Restore",
        busyLabel: "Restoring…",
        danger: true,
        onConfirm: async (passcode) => {
          setConfirmBusy(true);
          try {
            const imported = await importBackupFile(file, passcode);
            const result = await restoreLocalBackup(imported.id, passcode);
            setPasscodeState(null);
            showSuccess(
              `Restored from ${imported.id}. Safety backup ${result?.safetyBackup?.id || ""} created. Sign in again with the account from the backup.`.trim()
            );
            // The restored dump carries its own users and sessions, so the current
            // session usually no longer exists. Return to the sign-in page.
            setTimeout(() => window.location.assign("/"), 2500);
          } catch (err) {
            rethrowPasscodeErrors(err, "Restore failed.");
          } finally {
            setConfirmBusy(false);
          }
        },
      });
      return;
    }

    setTransferBusy(true);
    setTransferError("");
    try {
      if (mode === "cloud-upload") {
        const ids = transferDialog.ids || [];
        setUploading(true);
        const cloudFiles = await listCloudBackups();
        const cloudNames = new Set(cloudFiles.map((f) => String(f.name || "")));
        let uploaded = 0;
        let skipped = 0;
        for (const id of ids) {
          if (cloudNames.has(`${id}.sql`)) {
            skipped += 1;
            continue;
          }
          await uploadCloudBackup(id);
          uploaded += 1;
        }
        const files = await listCloudBackups();
        setCloudBackups(mapCloudFiles(files));
        setTransferDialog(null);
        setSelectedIds(new Set());
        if (ids.length === 1) {
          if (uploaded) showSuccess(`Backup ${ids[0]} uploaded to cloud.`);
          else showSuccess(`Backup ${ids[0]} is already synced to cloud.`);
        } else {
          showSuccess(`Uploaded ${uploaded}, skipped ${skipped} (already synced).`);
        }
        return;
      }
    } catch (err) {
      if (err?.code === "google_reconnect_required") {
        handleCloudError(err);
        setTransferDialog(null);
      } else {
        setTransferError(err.message || "Could not complete the request.");
      }
    } finally {
      setUploading(false);
      setRetrieving(false);
      setTransferBusy(false);
    }
  };

  const handleRestoreLocal = (backup) =>
    openPasscodeDialog({
      title: "Restore from this backup?",
      bodyText:
        "This will replace the current database with the selected snapshot. A safety backup of the current state will be created first. The backup carries its own user accounts, so you will sign in again with the account from the backup. This cannot be undone.",
      names: [backup.id],
      namesLabel: "Backup",
      confirmLabel: "Restore",
      busyLabel: "Restoring…",
      danger: true,
      onConfirm: async (passcode) => {
        if (restoring) return;
        setRestoring(true);
        setConfirmBusy(true);
        try {
          const result = await restoreLocalBackup(backup.id, passcode);
          setRestoreLogs((prev) => [
            {
              id: `RS-${Date.now()}`,
              backupId: backup.id,
              timestamp: Date.now(),
              type: "Local",
            },
            ...prev,
          ]);
          setPasscodeState(null);
          showSuccess(
            `Restored from ${backup.id}. Safety backup ${result?.safetyBackup?.id || ""} created. Sign in again with the account from the backup.`.trim()
          );
          // The restored dump replaces users and sessions, so the current
          // session usually disappears. Return to the sign-in page.
          setTimeout(() => window.location.assign("/"), 2500);
        } catch (err) {
          rethrowPasscodeErrors(err, "Restore failed.");
        } finally {
          setRestoring(false);
          setConfirmBusy(false);
        }
      },
    });

  const handleRetrieveCloud = (file) =>
    openPasscodeDialog({
      title: "Retrieve from Google Drive?",
      bodyText: file.legacy
        ? "This backup was uploaded by an older version and uses this computer's key. The snapshot is saved as a local backup; it does not change the current database yet."
        : "This file is a plain MySQL dump. The snapshot is saved as a local backup; it does not change the current database yet.",
      names: [file.label || file.id],
      namesLabel: "Cloud backup",
      confirmLabel: "Retrieve",
      busyLabel: "Retrieving…",
      danger: false,
      hideWarning: true,
      onConfirm: async (passcode) => {
        setRetrieving(true);
        setConfirmBusy(true);
        try {
          const retrieved = await retrieveCloudBackup(file.id, passcode);
          setPasscodeState(null);
          showSuccess(`Retrieved cloud backup as local backup ${retrieved?.id || ""}.`.trim());
          setActiveTab("local");
          await loadBackups();
        } catch (err) {
          if (err?.code === "google_reconnect_required") {
            handleCloudError(err, "Retrieve failed.");
            setPasscodeState(null);
            return;
          }
          rethrowPasscodeErrors(err, "Retrieve failed.");
        } finally {
          setRetrieving(false);
          setConfirmBusy(false);
        }
      },
    });

  const requestDelete = (backup) =>
    openPasscodeDialog({
      title: "Delete backup?",
      bodyText:
        "This snapshot will be permanently removed. You will no longer be able to restore this exact state. This cannot be undone.",
      names: [backup.id],
      namesLabel: "Backup",
      confirmLabel: "Delete",
      busyLabel: "Deleting…",
      danger: true,
      onConfirm: async (passcode) => {
        setConfirmBusy(true);
        try {
          await deleteBackup(backup.id, passcode);
          setBackups((prev) => prev.filter((b) => b.id !== backup.id));
          setPasscodeState(null);
          showDelete(`Backup ${backup.id} deleted.`, { key: "backup-delete" });
        } catch (err) {
          rethrowPasscodeErrors(err, "Could not delete backup.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });

  const transferMode = transferDialog?.mode;
  const transferTitles = {
    export: "Save transfer file",
    import: "Restore from a file",
    "cloud-upload": "Upload to Google Drive",
  };
  const transferMessages = {
    export:
      "This saves a plain MySQL dump (.sql) file for another computer. Use Restore from file on that computer to import it.",
    import:
      "Choose a plain MySQL dump (.sql) file from your computer. The current database is replaced after a safety backup is created. The backup carries its own user accounts, so you will sign in again with the account from the backup. This cannot be undone.",
    "cloud-upload":
      "The backup is uploaded as a plain MySQL dump (.sql). It is not encrypted, so anyone with access to this Google Drive account can read it.",
  };
  const transferMessage = transferMessages[transferMode] || "";
  const transferLabels = {
    export: "Create file",
    import: "Restore",
    "cloud-upload": "Upload",
  };

  return (
    <>
      <Helmet>
        <title>Backup & Restore | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="settings-content-card backup-page">
        <SettingsPageHeader
          icon={<Database size={18} />}
                     title="Settings / Backup & Restore"
          actions={
            <div className="backup-header-actions">
              <button
                type="button"
                className="settings-save-btn settings-save-btn--ghost"
                onClick={openImportDialog}
              >
                <FileUp size={16} />
                Restore from file
              </button>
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
          }
        />

        <div className="backup-restore-tip" role="note">
          <Info size={16} aria-hidden="true" />
          <p>
            <strong>Moving to a new computer or recovering old data?</strong> Use{" "}
            <strong>Restore from file</strong> with a plain .sql backup file. You can
            also open <strong>Cloud backups (Google Drive)</strong>, connect Google
            Drive, and retrieve a backup. Backup files are plain MySQL dump files.
            Restoring replaces all current data, and you will sign in again with the
            account from the backup.
          </p>
        </div>

        <div className="backup-tabs" role="tablist" aria-label="Backup location">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "local"}
            className={`backup-tab ${activeTab === "local" ? "active" : ""}`}
            onClick={() => setActiveTab("local")}
          >
            Local backups
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cloud"}
            className={`backup-tab ${activeTab === "cloud" ? "active" : ""}`}
            onClick={() => setActiveTab("cloud")}
          >
            Cloud backups (Google Drive)
          </button>
        </div>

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

        {activeTab === "local" && (
        <section className="backup-section" aria-label="Backup management">
          <header className="backup-section-header">
            <div className="backup-section-heading">
              <h3>Backups</h3>
              <p>Saved snapshots of system data.</p>
            </div>
            <div className="backup-actions">
              <button
                type="button"
                className="backup-icon-btn"
                title="Refresh"
                aria-label="Refresh backups"
                onClick={handleRefresh}
                disabled={refreshing || loading}
              >
                <RotateCw size={16} className={refreshing ? "spin" : undefined} />
              </button>
            </div>
          </header>

          <div className="backup-table-wrapper">
            <table className="backup-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all backups"
                      checked={backups.length > 0 && selectedIds.size === backups.length}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th>ID</th>
                  <th>Created by</th>
                  <th>Created</th>
                  <th className="backup-col-num">Size</th>
                  <th>Status</th>
                  <th className="backup-col-actions" scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={7} className="backup-empty">
                      <div className="backup-loading">
                        <RotateCw size={18} className="spin" aria-hidden="true" />
                        <span>Loading…</span>
                      </div>
                    </td>
                  </tr>
                )}
                {!loading && backups.length === 0 && (
                  <tr>
                    <td colSpan={7} className="backup-empty">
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
                  <tr key={backup.id} onContextMenu={(e) => handleContextMenu(e, backup, "local")}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${backup.id}`}
                        checked={selectedIds.has(backup.id)}
                        onChange={() => toggleSelected(backup.id)}
                      />
                    </td>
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
                          disabled={restoring}
                          onClick={() => handleRestoreLocal(backup)}
                        >
                          <ArchiveRestore size={15} aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn"
                          title={`Save ${backup.id} as a transfer file`}
                          aria-label={`Save ${backup.id} as a transfer file`}
                          onClick={() => openExportDialog(backup)}
                        >
                          <FileDown size={15} aria-hidden="true" />
                          <span>Save file</span>
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn"
                          title={cloudStatus.connected ? `Upload ${backup.id} to cloud` : "Connect Google Drive first"}
                          aria-label={`Upload ${backup.id} to cloud`}
                          disabled={!cloudStatus.connected || uploading}
                          onClick={() => handleUploadBackup(backup.id)}
                        >
                          <Upload size={15} aria-hidden="true" />
                          <span>Upload</span>
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn delete"
                          title={`Delete ${backup.id}`}
                          aria-label={`Delete ${backup.id}`}
                          onClick={() => requestDelete(backup)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        )}

        {activeTab === "cloud" && (
        <section className="backup-section" aria-label="Cloud backups">
          <header className="backup-section-header">
            <div className="backup-section-heading">
              <h3>Cloud backups (Google Drive)</h3>
              <p>Plain MySQL dump files stored in Google Drive. Retrieve one to local storage.</p>
            </div>
            <div className="backup-actions">
              {!cloudStatus.connected && (
                <button
                  type="button"
                  className="settings-save-btn"
                  onClick={handleConnectCloud}
                  disabled={!cloudStatus.configured}
                  title={
                    !cloudStatus.configured
                      ? "Google Drive keys are missing in the backend env file."
                      : undefined
                  }
                >
                  Connect Google Drive
                </button>
              )}
              {cloudStatus.connected && (
                <button type="button" className="settings-save-btn" onClick={handleDisconnectCloud}>
                  Disconnect Google Drive
                </button>
              )}

            </div>
          </header>
          {!cloudStatus.configured && (
            <p className="backup-cloud-config-note" role="status">
              Google Drive is not set up on this backend. Add GOOGLE_CLIENT_ID and
              GOOGLE_CLIENT_SECRET to the env file the backend uses, then restart the backend.
            </p>
          )}
          <div className="backup-table-wrapper">
            <table className="backup-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all cloud backups"
                      checked={cloudBackups.length > 0 && selectedCloudIds.size === cloudBackups.length}
                      onChange={toggleSelectAllCloud}
                    />
                  </th>
                  <th>ID</th>
                  <th>Created</th>
                  <th className="backup-col-num">Size</th>
                  <th>Status</th>
                  <th className="backup-col-actions" scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {cloudLoading && (
                  <tr>
                    <td colSpan={6} className="backup-empty">
                      <div className="backup-loading">
                        <RotateCw size={18} className="spin" aria-hidden="true" />
                        <span>Loading…</span>
                      </div>
                    </td>
                  </tr>
                )}
                {!cloudLoading && !cloudStatus.connected && (
                  <tr>
                    <td colSpan={6} className="backup-empty">
                      <EmptyState
                        icon={Inbox}
                        title="Google Drive not connected."
                        description="Click Connect Google Drive to enable cloud backups."
                        compact
                      />
                    </td>
                  </tr>
                )}
                {!cloudLoading && cloudStatus.connected && cloudBackups.length === 0 && (
                  <tr>
                    <td colSpan={6} className="backup-empty">
                      <EmptyState
                        icon={Inbox}
                        title="No cloud backups yet."
                        description="Upload a local backup to store it in Google Drive."
                        compact
                      />
                    </td>
                  </tr>
                )}
                {cloudBackups.map((backup) => (
                  <tr key={backup.id} onContextMenu={(e) => handleContextMenu(e, backup, "cloud")}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${backup.id}`}
                        checked={selectedCloudIds.has(backup.id)}
                        onChange={() => toggleSelectedCloud(backup.id)}
                      />
                    </td>
                    <td className="backup-id-cell">
                      {backup.label || backup.id}
                      {backup.hint && <span className="backup-id-hint">Hint: {backup.hint}</span>}
                    </td>
                    <td title={formatStamp(backup.createdAt)}>
                      {formatRelativeTime(backup.createdAt)}
                    </td>
                    <td className="backup-col-num">{formatSize(backup.size)}</td>
                    <td>
                      <span className="status-pill status-success">
                        {backup.status}
                      </span>
                    </td>
                    <td className="backup-col-actions">
                      <div className="backup-actions">
                        <button
                          type="button"
                          className="backup-action-btn restore"
                          title={
                            backup.legacyTransfer
                              ? "Old File-key backup. This format is no longer supported."
                              : `Retrieve ${backup.label || backup.id} from cloud to local`
                          }
                          aria-label={`Retrieve ${backup.id}`}
                          disabled={retrieving || backup.legacyTransfer}
                          onClick={() => handleRetrieveCloud(backup)}
                        >
                          <Download size={15} aria-hidden="true" />
                          <span>Retrieve</span>
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn delete"
                          title={`Delete ${backup.id}`}
                          aria-label={`Delete ${backup.id}`}
                          onClick={() => requestDeleteCloud(backup)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        )}

        <section className="backup-schedule-panel" aria-label="Automatic backups">
          <div className="backup-schedule-header">
            <div className="backup-schedule-title">
              <Clock size={16} aria-hidden="true" />
              <div>
                <h3>Automatic backups</h3>
                <p>Create one backup every day at a set Philippine time. Manual backups are not changed.</p>
              </div>
            </div>
          </div>

          <label className="backup-transfer-check backup-schedule-enable">
            <input
              type="checkbox"
              checked={schedule.enabled}
              onChange={(event) =>
                setSchedule((prev) => ({ ...prev, enabled: event.target.checked }))
              }
              disabled={scheduleLoading || scheduleSaving}
            />
            <span>Enable daily backup</span>
          </label>

          <div className="backup-schedule-grid">
            <label className="backup-transfer-field">
              <span>Time (Philippine time)</span>
              <input
                type="time"
                value={schedule.time}
                onChange={(event) =>
                  setSchedule((prev) => ({ ...prev, time: event.target.value }))
                }
                disabled={scheduleLoading || scheduleSaving}
              />
            </label>
            <label className="backup-transfer-field">
              <span>Local backups to keep</span>
              <input
                type="number"
                min="0"
                max="365"
                value={schedule.keepLocal}
                onChange={(event) =>
                  setSchedule((prev) => ({
                    ...prev,
                    keepLocal: event.target.value === "" ? "" : Number(event.target.value),
                  }))
                }
                disabled={scheduleLoading || scheduleSaving}
              />
              <small className="backup-transfer-note">0 keeps all. Manual backups are never removed.</small>
            </label>
            <label className="backup-transfer-field">
              <span>Cloud backups to keep</span>
              <input
                type="number"
                min="0"
                max="365"
                value={schedule.keepCloud}
                onChange={(event) =>
                  setSchedule((prev) => ({
                    ...prev,
                    keepCloud: event.target.value === "" ? "" : Number(event.target.value),
                  }))
                }
                disabled={scheduleLoading || scheduleSaving}
              />
              <small className="backup-transfer-note">0 keeps all. Only automatic uploads are removed.</small>
            </label>
          </div>

          <div className="backup-schedule-cloud-option">
            <label className="backup-transfer-check">
              <input
                type="checkbox"
                checked={schedule.uploadCloud}
                onChange={(event) =>
                  setSchedule((prev) => ({ ...prev, uploadCloud: event.target.checked }))
                }
                disabled={scheduleLoading || scheduleSaving}
              />
              <span>Also upload each automatic backup to Google Drive</span>
            </label>
            <p className="backup-schedule-note">
              Cloud upload needs Google Drive connected. If it is not connected,
              the local backup still runs and the upload is skipped.
            </p>
          </div>
          <p className="backup-schedule-last">
            {scheduleLastRun
              ? `Last automatic run: ${scheduleLastRun.at ? formatStamp(scheduleLastRun.at) : scheduleLastRun.date} — ${
                  scheduleLastRun.status === "success"
                    ? "Completed"
                    : scheduleLastRun.status === "partial"
                      ? "Local backup completed; cloud upload skipped or failed"
                      : "Failed"
                }${scheduleLastRun.backupId ? ` (${scheduleLastRun.backupId})` : ""}${
                  scheduleLastRun.message ? `. ${scheduleLastRun.message}` : ""
                }`
              : "No automatic backup has run yet."}
          </p>
          {scheduleError && (
            <p className="backup-transfer-error" role="alert">
              {scheduleError}
            </p>
          )}
          <div className="backup-schedule-actions">
            <button
              type="button"
              className="settings-save-btn"
              onClick={handleSaveSchedule}
              disabled={scheduleLoading || scheduleSaving}
            >
              <Check size={16} aria-hidden="true" />
              {scheduleSaving ? "Saving…" : "Save schedule"}
            </button>
            {scheduleLoading && <span className="backup-schedule-loading">Loading…</span>}
          </div>
        </section>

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
                        description="Restore a backup to record an operation here."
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

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="backup-context-menu"
          style={{ position: "fixed", left: contextMenu.x, top: contextMenu.y, zIndex: 1000 }}
          onContextMenu={(e) => e.preventDefault()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {contextMenu.kind === "local" && (
            <>
              <button
                type="button"
                onClick={() => {
                  toggleSelected(contextMenu.backup.id);
                  setContextMenu(null);
                }}
              >
                <Check size={14} />
                <span>{selectedIds.has(contextMenu.backup.id) ? "Deselect" : "Select"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  openExportDialog(contextMenu.backup);
                  setContextMenu(null);
                }}
              >
                <FileDown size={14} />
                <span>Save transfer file</span>
              </button>
              {cloudStatus.connected && (
                <button
                  type="button"
                  onClick={() => {
                    handleUploadBackup(contextMenu.backup.id);
                    setContextMenu(null);
                  }}
                >
                  <Upload size={14} />
                  <span>Upload to cloud</span>
                </button>
              )}
              <button
                type="button"
                className="danger"
                onClick={() => {
                  requestDelete(contextMenu.backup);
                  setContextMenu(null);
                }}
              >
                <Trash2 size={14} />
                <span>Delete</span>
              </button>
            </>
          )}
          {contextMenu.kind === "cloud" && (
            <>
              <button
                type="button"
                onClick={() => {
                  toggleSelectedCloud(contextMenu.backup.id);
                  setContextMenu(null);
                }}
              >
                <Check size={14} />
                <span>{selectedCloudIds.has(contextMenu.backup.id) ? "Deselect" : "Select"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRetrieveCloud(contextMenu.backup);
                  setContextMenu(null);
                }}
              >
                <Download size={14} />
                <span>Retrieve to local</span>
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  requestDeleteCloud(contextMenu.backup);
                  setContextMenu(null);
                }}
              >
                <Trash2 size={14} />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      )}

      {(activeTab === "local" ? selectedIds.size : selectedCloudIds.size) > 0 && (
        <div className="backup-floating-bar" role="toolbar" aria-label="Bulk actions">
          <span className="backup-floating-count">
            {activeTab === "local" ? selectedIds.size : selectedCloudIds.size} selected
          </span>
          <div className="backup-floating-actions">
            {activeTab === "local" && cloudStatus.connected && (
              <button
                type="button"
                className="backup-floating-btn"
                onClick={handleUploadSelected}
                disabled={uploading}
              >
                <Upload size={16} />
                {uploading ? "Uploading…" : "Upload"}
              </button>
            )}
            {activeTab === "local" && (
              <button
                type="button"
                className="backup-floating-btn danger"
                onClick={handleDeleteSelected}
              >
                <Trash2 size={16} />
                Delete
              </button>
            )}
            {activeTab === "cloud" && (
              <button
                type="button"
                className="backup-floating-btn"
                onClick={handleRetrieveSelectedCloud}
                disabled={retrieving}
              >
                <Download size={16} />
                {retrieving ? "Retrieving…" : "Retrieve"}
              </button>
            )}
            {activeTab === "cloud" && (
              <button
                type="button"
                className="backup-floating-btn danger"
                onClick={handleDeleteSelectedCloud}
              >
                <Trash2 size={16} />
                Delete
              </button>
            )}
            <button
              type="button"
              className="backup-floating-btn ghost"
              onClick={() =>
                activeTab === "local" ? setSelectedIds(new Set()) : setSelectedCloudIds(new Set())
              }
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {creating && (
        <div
          className="backup-busy-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backup-busy-title"
          aria-describedby="backup-busy-desc"
        >
          <div className="backup-busy-card">
            <RotateCw size={28} className="spin backup-busy-icon" aria-hidden="true" />
            <h3 id="backup-busy-title">Creating backup…</h3>
            <p id="backup-busy-desc">
              The system is copying the database. This can take several minutes on a large or
              remote database. You can cancel and try again later.
            </p>
            <button
              type="button"
              className="backup-busy-cancel"
              ref={cancelButtonRef}
              onClick={handleCancelBackup}
              disabled={cancelling}
            >
              {cancelling ? "Cancelling…" : "Cancel backup"}
            </button>
          </div>
        </div>
      )}

      <SecurityPasscodeConfirmDialog
        open={Boolean(passcodeState)}
        count={0}
        hideCount
        hideWarning={passcodeState?.hideWarning}
        title={passcodeState?.title}
        bodyText={passcodeState?.bodyText}
        names={passcodeState?.names || []}
        namesLabel={passcodeState?.namesLabel || "Selected backups"}
        confirmLabel={passcodeState?.confirmLabel}
        busyLabel={passcodeState?.busyLabel}
        busy={confirmBusy}
        danger={passcodeState?.danger}
        onConfirm={passcodeState?.onConfirm}
        onCancel={() => !confirmBusy && setPasscodeState(null)}
      />

      <ConfirmDialog
        open={Boolean(transferDialog)}
        title={transferTitles[transferMode] || "Backup file"}
        subject={
          transferMode === "export" ? transferDialog?.backup?.id : transferDialog?.label
        }
        message={transferMessage}
        confirmLabel={transferLabels[transferMode] || "Continue"}
        danger={transferMode === "import"}
        busy={transferBusy}
        confirmDisabled={transferMode === "export" && !transferAck}
        onConfirm={handleTransferConfirm}
        onCancel={closeTransferDialog}
      >
        {transferMode === "export" && (
          <div className="backup-transfer-warning" role="note">
            <p>
              This file is not encrypted. Anyone who can open it can read all HR data. Save it
              only in a secured folder, and delete it after you restore it.
            </p>
            <label className="backup-transfer-check">
              <input
                type="checkbox"
                checked={transferAck}
                onChange={(event) => setTransferAck(event.target.checked)}
              />
              I understand this file is not protected.
            </label>
          </div>
        )}
        {transferMode === "import" && (
          <div className="backup-transfer-field">
            <span>Backup file (.sql)</span>
            <label className="backup-transfer-file">
              <input
                type="file"
                className="backup-transfer-file-input"
                accept=".sql"
                onChange={(event) => {
                  setTransferFile(event.target.files?.[0] || null);
                  setTransferError("");
                }}
              />
              <span className="backup-transfer-file-btn">
                <FileUp size={16} aria-hidden="true" />
                Choose file
              </span>
              <span className={`backup-transfer-file-name${transferFile ? "" : " is-empty"}`}>
                {transferFile ? transferFile.name : "No file chosen"}
              </span>
            </label>
          </div>
        )}
        {transferError && (
          <p className="backup-transfer-error" role="alert">
            {transferError}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
