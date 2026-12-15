import { useEffect, useMemo, useRef, useState } from "react";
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
  KeyRound,
  Copy,
  Clock,
} from "lucide-react";
import { Helmet } from "react-helmet-async";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import { SettingsPageHeader } from "../components/settings/SettingsBlocks";
import { showCreate, showDelete, showError, showSuccess } from "../utils/toast";
import { listBackups, createBackup, deleteBackup, deleteBackups, restoreLocalBackup, exportBackupFile, importBackupFile, getCloudStatus, connectCloud, disconnectCloud, listCloudBackups, uploadCloudBackup, deleteCloudBackup, deleteCloudBackups, retrieveCloudBackup, retrieveCloudBackups, getFileKeyStatus, saveFileKey, getBackupSchedule, saveBackupSchedule } from "../api/backupApi";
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

// Cloud files are `.hrisbackup` transfer files now; older uploads used
// `.sql.gz.enc` and may still be listed from Google Drive.
const DEFAULT_SCHEDULE = {
  enabled: false,
  time: "02:00",
  uploadCloud: false,
  keepLocal: 14,
  keepCloud: 14,
};

const CLOUD_BACKUP_EXT = /\.(hrisbackup|sql\.gz\.enc)$/i;

function mapCloudFiles(files) {
  return files.map((f) => {
    const legacy = /\.sql\.gz\.enc$/i.test(String(f.name || ""));
    return {
      id: f.id,
      label: String(f.name || f.id).replace(CLOUD_BACKUP_EXT, ""),
      createdAt: f.createdTime ? new Date(f.createdTime).getTime() : Date.now(),
      size: (Number(f.size) || 0) / (1024 * 1024),
      status: legacy ? "legacy" : "synced",
      legacy,
      hint: String(f.description || "").trim(),
    };
  });
}

export default function BackupRecoveryPage() {
  const [backups, setBackups] = useState([]);
  const [restoreLogs, setRestoreLogs] = useState([]);
  const [creating, setCreating] = useState(false);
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
  const [confirmState, setConfirmState] = useState(null);
  const [transferDialog, setTransferDialog] = useState(null);
  const [transferFileKey, setTransferFileKey] = useState("");
  const [transferFile, setTransferFile] = useState(null);
  const [transferError, setTransferError] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [useOtherKey, setUseOtherKey] = useState(false);
  const [fileKeyStatus, setFileKeyStatus] = useState({ configured: false, hint: "" });
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);
  const [newFileKey, setNewFileKey] = useState("");
  const [newFileKeyConfirm, setNewFileKeyConfirm] = useState("");
  const [newFileKeyHint, setNewFileKeyHint] = useState("");
  const [fileKeySavedChecked, setFileKeySavedChecked] = useState(false);
  const [fileKeyError, setFileKeyError] = useState("");
  const [fileKeyBusy, setFileKeyBusy] = useState(false);
  const [keyCopied, setKeyCopied] = useState(false);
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

  const loadFileKeyStatus = async () => {
    try {
      const status = await getFileKeyStatus();
      const next = { configured: Boolean(status?.configured), hint: status?.hint || "" };
      setFileKeyStatus(next);
      return next;
    } catch {
      return null;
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

  const openKeyDialog = () => {
    setNewFileKey("");
    setNewFileKeyConfirm("");
    setNewFileKeyHint(fileKeyStatus.hint || "");
    setFileKeySavedChecked(false);
    setFileKeyError("");
    setKeyCopied(false);
    setKeyDialogOpen(true);
  };

  const closeKeyDialog = () => {
    if (fileKeyBusy) return;
    setKeyDialogOpen(false);
    setFileKeyError("");
  };

  const handleCopyFileKey = async () => {
    if (!newFileKey) return;
    try {
      await navigator.clipboard.writeText(newFileKey);
      setKeyCopied(true);
    } catch {
      setFileKeyError("Could not copy. Select the File key and copy it by hand.");
    }
  };

  const handleSaveFileKey = async () => {
    if (fileKeyBusy) return;
    if (newFileKey.length < 8) {
      setFileKeyError("Use a File key with at least 8 characters.");
      return;
    }
    if (newFileKey !== newFileKeyConfirm) {
      setFileKeyError("The two File keys do not match.");
      return;
    }
    if (!fileKeySavedChecked) {
      setFileKeyError("Confirm that you saved this File key in a safe place.");
      return;
    }
    setFileKeyBusy(true);
    setFileKeyError("");
    try {
      const status = await saveFileKey(newFileKey, newFileKeyHint);
      setFileKeyStatus({ configured: Boolean(status?.configured), hint: status?.hint || "" });
      setKeyDialogOpen(false);
      setNewFileKey("");
      setNewFileKeyConfirm("");
      showSuccess("Backup File key saved.");
    } catch (err) {
      setFileKeyError(err.message || "Could not save the Backup File key.");
    } finally {
      setFileKeyBusy(false);
    }
  };

  useEffect(() => {
    loadBackups();
    loadFileKeyStatus();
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
    setCreating(true);
    try {
      const created = await createBackup();
      setBackups((prev) => [normalizeBackup(created), ...prev]);
      showCreate(`Backup ${created.id} created.`, { key: "backup-create" });
    } catch (err) {
      showError(err.message || "Could not create backup.");
    } finally {
      setCreating(false);
    }
  };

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

  const requestDeleteCloud = (file) =>
    setConfirmState({
      title: "Delete cloud backup?",
      subject: file.id,
      message: "This snapshot will be permanently removed from Google Drive.",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteCloudBackup(file.id);
          setCloudBackups((prev) => prev.filter((b) => b.id !== file.id));
          setConfirmState(null);
          showDelete(`Cloud backup ${file.id} deleted.`, { key: "cloud-delete" });
        } catch (err) {
          handleCloudError(err, "Could not delete cloud backup.");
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
    setConfirmState({
      title: "Delete selected backups?",
      subject: `${ids.length} backup(s)`,
      message: "These snapshots will be permanently removed. This cannot be undone.",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteBackups(ids);
          setBackups((prev) => prev.filter((b) => !selectedIds.has(b.id)));
          setSelectedIds(new Set());
          setConfirmState(null);
          showDelete(`${ids.length} backup(s) deleted.`, { key: "backup-bulk-delete" });
        } catch (err) {
          showError(err.message || "Could not delete backups.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleDeleteSelectedCloud = () => {
    if (!selectedCloudIds.size) return;
    const ids = [...selectedCloudIds];
    setConfirmState({
      title: "Delete selected cloud backups?",
      subject: `${ids.length} cloud backup(s)`,
      message: "These snapshots will be permanently removed from Google Drive. This cannot be undone.",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteCloudBackups(ids);
          setCloudBackups((prev) => prev.filter((b) => !selectedCloudIds.has(b.id)));
          setSelectedCloudIds(new Set());
          setConfirmState(null);
          showDelete(`${ids.length} cloud backup(s) deleted.`, { key: "cloud-bulk-delete" });
        } catch (err) {
          handleCloudError(err, "Could not delete cloud backups.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleRetrieveSelectedCloud = () => {
    if (!selectedCloudIds.size) return;
    openCloudRetrieveDialog(
      [...selectedCloudIds],
      `${selectedCloudIds.size} cloud backup(s)`
    );
  };

  const openExportDialog = (backup) => {
    if (!fileKeyStatus.configured) {
      showError("Set a Backup File key first.");
      openKeyDialog();
      return;
    }
    setTransferDialog({ mode: "export", backup });
    setTransferFileKey("");
    setTransferFile(null);
    setTransferError("");
    setUseOtherKey(false);
  };

  const openImportDialog = () => {
    setTransferDialog({ mode: "import" });
    setTransferFileKey("");
    setTransferFile(null);
    setTransferError("");
    setUseOtherKey(false);
  };

  const openCloudUploadDialog = (ids) => {
    if (!fileKeyStatus.configured) {
      showError("Set a Backup File key first.");
      openKeyDialog();
      return;
    }
    setTransferDialog({ mode: "cloud-upload", ids });
    setTransferFileKey("");
    setTransferFile(null);
    setTransferError("");
    setUseOtherKey(false);
  };

  const openCloudRetrieveDialog = (ids, label) => {
    const selected = ids.map((id) => cloudBackups.find((b) => b.id === id)).filter(Boolean);
    const legacyOnly = ids.length > 0 && selected.length === ids.length && selected.every((b) => b.legacy);
    const hints = [...new Set(selected.map((b) => b.hint).filter(Boolean))];
    setTransferDialog({ mode: "cloud-retrieve", ids, label, legacyOnly, hints });
    setTransferFileKey("");
    setTransferFile(null);
    setTransferError("");
    setUseOtherKey(false);
  };

  const closeTransferDialog = () => {
    if (transferBusy) return;
    setTransferDialog(null);
    setTransferError("");
  };

  const handleTransferConfirm = async () => {
    if (!transferDialog || transferBusy) return;
    const mode = transferDialog.mode;
    const needsKeyInput = mode !== "export" && mode !== "cloud-upload"
      && !(mode === "cloud-retrieve" && transferDialog.legacyOnly)
      && (!fileKeyStatus.configured || useOtherKey);
    if (needsKeyInput && transferFileKey.length < 8) {
      setTransferError("Use a File key with at least 8 characters.");
      return;
    }

    if (mode === "import" && !transferFile) {
      setTransferError("Choose a transfer file first.");
      return;
    }

    const suppliedKey = needsKeyInput ? transferFileKey : "";
    const cloudHint = transferDialog.hints?.[0] || "";
    setTransferBusy(true);
    setTransferError("");
    try {
      if (mode === "export") {
        const blob = await exportBackupFile(transferDialog.backup.id);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${transferDialog.backup.id}.hrisbackup`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setTransferDialog(null);
        showSuccess(`Transfer file for ${transferDialog.backup.id} saved.`);
        return;
      }

      if (mode === "import") {
        const imported = await importBackupFile(transferFile, suppliedKey);
        const result = await restoreLocalBackup(imported.id);
        await loadFileKeyStatus();
        setTransferDialog(null);
        showSuccess(
          `Restored from ${imported.id}. Safety backup ${result?.safetyBackup?.id || ""} created. Sign in again with the account from the backup.`.trim()
        );
        // The restored dump carries its own users and sessions, so the current
        // session usually no longer exists. Return to the sign-in page.
        setTimeout(() => window.location.assign("/"), 2500);
        return;
      }

      if (mode === "cloud-upload") {
        const ids = transferDialog.ids || [];
        setUploading(true);
        const cloudFiles = await listCloudBackups();
        const cloudNames = new Set(cloudFiles.map((f) => String(f.name || "")));
        let uploaded = 0;
        let skipped = 0;
        for (const id of ids) {
          if (cloudNames.has(`${id}.hrisbackup`)) {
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

      if (mode === "cloud-retrieve") {
        const ids = transferDialog.ids || [];
        setRetrieving(true);
        let okCount = 0;
        if (ids.length === 1) {
          const retrieved = await retrieveCloudBackup(ids[0], suppliedKey, cloudHint);
          await loadFileKeyStatus();
          setTransferDialog(null);
          showSuccess(`Retrieved cloud backup as local backup ${retrieved?.id || ""}.`.trim());
        } else {
          const res = await retrieveCloudBackups(ids, suppliedKey, cloudHint);
          await loadFileKeyStatus();
          okCount = (res?.results || []).filter((r) => r.ok).length;
          setTransferDialog(null);
          showSuccess(`Retrieved ${okCount} cloud backup(s) to local.`);
          setSelectedCloudIds(new Set());
        }
        setActiveTab("local");
        await loadBackups();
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
    setConfirmState({
      title: "Restore from this backup?",
      subject: backup.id,
      message:
        "This will replace the current database with the selected snapshot. A safety backup of the current state will be created first. The backup carries its own user accounts, so you will sign in again with the account from the backup. This cannot be undone.",
      confirmLabel: "Restore",
      danger: true,
      onConfirm: async () => {
        if (restoring) return;
        setRestoring(true);
        setConfirmBusy(true);
        try {
          const result = await restoreLocalBackup(backup.id);
          setRestoreLogs((prev) => [
            {
              id: `RS-${Date.now()}`,
              backupId: backup.id,
              timestamp: Date.now(),
              type: "Local",
            },
            ...prev,
          ]);
          setConfirmState(null);
          showSuccess(
            `Restored from ${backup.id}. Safety backup ${result?.safetyBackup?.id || ""} created. Sign in again with the account from the backup.`.trim()
          );
          // The restored dump replaces users and sessions, so the current
          // session usually disappears. Return to the sign-in page.
          setTimeout(() => window.location.assign("/"), 2500);
        } catch (err) {
          showError(err.message || "Restore failed.");
        } finally {
          setRestoring(false);
          setConfirmBusy(false);
        }
      },
    });

  const handleRetrieveCloud = (file) =>
    openCloudRetrieveDialog([file.id], file.label || file.id);

  const requestDelete = (backup) =>
    setConfirmState({
      title: "Delete backup?",
      subject: backup.id,
      message:
        "This snapshot will be permanently removed. You will no longer be able to restore this exact state.",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteBackup(backup.id);
          setBackups((prev) => prev.filter((b) => b.id !== backup.id));
          setConfirmState(null);
          showDelete(`Backup ${backup.id} deleted.`, { key: "backup-delete" });
        } catch (err) {
          showError(err.message || "Could not delete backup.");
        } finally {
          setConfirmBusy(false);
        }
      },
    });

  const transferMode = transferDialog?.mode;
  const transferNeedsKeyInput = transferMode !== "export"
    && transferMode !== "cloud-upload"
    && !(transferMode === "cloud-retrieve" && transferDialog?.legacyOnly)
    && (!fileKeyStatus.configured || useOtherKey);
  const transferCanUseSavedKey = (transferMode === "import"
    || (transferMode === "cloud-retrieve" && !transferDialog?.legacyOnly))
    && fileKeyStatus.configured;
  const savedKeyHint = fileKeyStatus.hint ? ` Hint: ${fileKeyStatus.hint}.` : "";
  const cloudHints = (transferDialog?.hints || []).filter(Boolean);
  const cloudHintText = cloudHints.length ? ` Hint from uploader: ${cloudHints.join("; ")}.` : "";
  const transferTitles = {
    export: "Save a transfer file",
    import: "Restore from a file",
    "cloud-upload": "Upload to Google Drive",
    "cloud-retrieve": "Retrieve from Google Drive",
  };
  const transferMessages = {
    export:
      `This file is locked with this computer's Backup File key.${savedKeyHint} Use the file and the same key to restore it on another computer.`,
    import:
      transferCanUseSavedKey && !useOtherKey
        ? `Choose a transfer file from your old computer. It will be unlocked with this computer's saved Backup File key.${savedKeyHint} The current database is replaced after a safety backup is created. The backup carries its own user accounts, so you will sign in again with the account from the backup. This cannot be undone.`
        : "Choose a transfer file from your old computer and enter its File key. The current database is replaced after a safety backup is created. The backup carries its own user accounts, so you will sign in again with the account from the backup. This cannot be undone.",
    "cloud-upload":
      `The cloud copy is locked with this computer's Backup File key.${savedKeyHint} Retrieve it on another computer with the same key.`,
    "cloud-retrieve":
      transferCanUseSavedKey && !useOtherKey
        ? `This computer's saved Backup File key unlocks the cloud backup.${savedKeyHint}${cloudHintText} The snapshot is saved as a local backup; it does not change the current database yet.`
        : `Enter the File key used when this backup was uploaded.${cloudHintText} The snapshot is saved as a local backup; it does not change the current database yet.`,
  };
  const transferMessage =
    transferMode === "cloud-retrieve" && transferDialog?.legacyOnly
      ? "This backup was uploaded by an older version and uses this computer's key. The snapshot is saved as a local backup; it does not change the current database yet."
      : transferMessages[transferMode] || "";
  const transferLabels = {
    export: "Create file",
    import: "Restore",
    "cloud-upload": "Upload",
    "cloud-retrieve": "Retrieve",
  };
  const keyDialogMessage = fileKeyStatus.configured
    ? `Changing the key affects new files and uploads only. Older backups still need the key used when they were made.${fileKeyStatus.hint ? ` Current hint: ${fileKeyStatus.hint}.` : ""}`
    : "This one File key protects every transfer file you save and every backup you upload to Google Drive. Record it in a password manager or the office safe. You will need it to restore on another computer.";

  return (
    <>
      <Helmet>
        <title>Backup & Restore | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="settings-content-card backup-page">
        <SettingsPageHeader
          icon={<Database size={18} />}
          title="Backup & Restore"
          description="Snapshot the database, keep copies on this computer and in Google Drive, and restore a known good state when you need it."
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
            <strong>Restore from file</strong> with a backup transfer file and its
            File key. You can also open <strong>Cloud backups (Google Drive)</strong>,
            connect Google Drive, and retrieve a backup with its File key. Restoring
            replaces all current data, and you will sign in again with the account from
            the backup.
          </p>
        </div>

        <div className="backup-filekey-bar" role="group" aria-label="Backup File key">
          <div className="backup-filekey-info">
            <KeyRound size={16} aria-hidden="true" />
            <div>
              <strong>Backup File key</strong>
              <span>
                {fileKeyStatus.configured
                  ? `Saved on this computer.${fileKeyStatus.hint ? ` Hint: ${fileKeyStatus.hint}` : ""}`
                  : "Not set. Set one key before saving a transfer file or uploading to Google Drive."}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="settings-save-btn settings-save-btn--ghost"
            onClick={openKeyDialog}
          >
            <KeyRound size={15} aria-hidden="true" />
            {fileKeyStatus.configured ? "Change File key" : "Set File key"}
          </button>
        </div>

        <section className="backup-schedule-panel" aria-label="Automatic backups">
          <div className="backup-schedule-header">
            <div className="backup-schedule-title">
              <Clock size={16} aria-hidden="true" />
              <div>
                <h3>Automatic backups</h3>
                <p>Create one backup every day at a set Philippine time. Manual backups are not changed.</p>
              </div>
            </div>
            <label className="backup-transfer-check backup-schedule-toggle">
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
          </div>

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
            Cloud upload needs Google Drive connected and a saved Backup File key. If either is missing,
            the local backup still runs and the upload is skipped.
          </p>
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
                  <th className="backup-col-actions" aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={7} className="backup-empty">Loading…</td>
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
                          <ArchiveRestore size={15} />
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn"
                          title={`Save ${backup.id} as a transfer file`}
                          aria-label={`Save ${backup.id} as a transfer file`}
                          onClick={() => openExportDialog(backup)}
                        >
                          <FileDown size={15} />
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn"
                          title={cloudStatus.connected ? `Upload ${backup.id} to cloud` : "Connect Google Drive first"}
                          aria-label={`Upload ${backup.id} to cloud`}
                          disabled={!cloudStatus.connected || uploading}
                          onClick={() => handleUploadBackup(backup.id)}
                        >
                          <Upload size={15} />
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
        )}

        {activeTab === "cloud" && (
        <section className="backup-section" aria-label="Cloud backups">
          <header className="backup-section-header">
            <div className="backup-section-heading">
              <h3>Cloud backups (Google Drive)</h3>
              <p>Encrypted snapshots stored offsite. Restore replaces local data.</p>
            </div>
            <div className="backup-actions">
              {!cloudStatus.connected && (
                <button type="button" className="settings-save-btn" onClick={handleConnectCloud} disabled={!cloudStatus.configured}>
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
                  <th className="backup-col-actions" aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {cloudLoading && (
                  <tr>
                    <td colSpan={6} className="backup-empty">Loading…</td>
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
                          className="backup-action-btn"
                          title={`Retrieve ${backup.label || backup.id} from cloud to local`}
                          aria-label={`Retrieve ${backup.id}`}
                          disabled={retrieving}
                          onClick={() => handleRetrieveCloud(backup)}
                        >
                          <Download size={15} />
                        </button>
                        <button
                          type="button"
                          className="backup-action-btn delete"
                          title={`Delete ${backup.id}`}
                          aria-label={`Delete ${backup.id}`}
                          onClick={() => requestDeleteCloud(backup)}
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
        )}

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

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        subject={confirmState?.subject}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={confirmBusy}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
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
        onConfirm={handleTransferConfirm}
        onCancel={closeTransferDialog}
      >
        {transferMode === "import" && (
          <div className="backup-transfer-field">
            <span>Transfer file</span>
            <label className="backup-transfer-file">
              <input
                type="file"
                className="backup-transfer-file-input"
                accept=".hrisbackup,.enc,.gz"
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
        {transferCanUseSavedKey && (
          <label className="backup-transfer-check">
            <input
              type="checkbox"
              checked={useOtherKey}
              onChange={(event) => {
                setUseOtherKey(event.target.checked);
                setTransferFileKey("");
                setTransferError("");
              }}
              disabled={transferBusy}
            />
            <span>Use a different File key</span>
          </label>
        )}
        {transferNeedsKeyInput && (
          <label className="backup-transfer-field">
            <span>File key</span>
            <input
              type="password"
              value={transferFileKey}
              onChange={(event) => setTransferFileKey(event.target.value)}
              autoComplete="current-password"
              autoFocus={transferMode !== "import"}
            />
          </label>
        )}
        {transferError && (
          <p className="backup-transfer-error" role="alert">
            {transferError}
          </p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={keyDialogOpen}
        title={fileKeyStatus.configured ? "Change Backup File key" : "Set Backup File key"}
        message={keyDialogMessage}
        confirmLabel="Save key"
        busy={fileKeyBusy}
        onConfirm={handleSaveFileKey}
        onCancel={closeKeyDialog}
      >
        <div className="backup-transfer-field">
          <span>File key</span>
          <div className="backup-key-input-row">
            <input
              type="text"
              value={newFileKey}
              onChange={(event) => {
                setNewFileKey(event.target.value);
                setKeyCopied(false);
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder="At least 8 characters"
              autoFocus
            />
            <button
              type="button"
              className="backup-key-copy-btn"
              onClick={handleCopyFileKey}
              disabled={!newFileKey}
            >
              <Copy size={15} aria-hidden="true" />
              {keyCopied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <label className="backup-transfer-field">
          <span>Repeat File key</span>
          <input
            type="text"
            value={newFileKeyConfirm}
            onChange={(event) => setNewFileKeyConfirm(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="backup-transfer-field">
          <span>Hint (optional)</span>
          <input
            type="text"
            value={newFileKeyHint}
            onChange={(event) => setNewFileKeyHint(event.target.value)}
            maxLength={120}
            placeholder="Example: office safe, 2026"
          />
          <small className="backup-transfer-note">
            Shown with the backup to help you remember the key. Do not type the key itself here.
          </small>
        </label>
        <label className="backup-transfer-check">
          <input
            type="checkbox"
            checked={fileKeySavedChecked}
            onChange={(event) => setFileKeySavedChecked(event.target.checked)}
            disabled={fileKeyBusy}
          />
          <span>I saved this File key in a safe place.</span>
        </label>
        {fileKeyError && (
          <p className="backup-transfer-error" role="alert">
            {fileKeyError}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
