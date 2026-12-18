import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AppWindow, Info, RefreshCw } from "lucide-react";
import {
  SettingsNotice,
  SettingsPageHeader,
  SettingsSection,
} from "../components/settings/SettingsBlocks";
import "../styles/pages/Settings.css";

// Version comes from the project configuration; only show it when it is a
// real value (the default "0.0.0" from npm init is not meaningful).
const APP_VERSION = (import.meta.env.VITE_APP_VERSION || "").trim() || null;

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return value;
  }
}

function formatSpace(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.ceil(bytes / (1024 ** 2))} MB`;
}

function describeSpaceProblem(space) {
  if (!space || space.enough) return "";
  const parts = [];
  if (space.installFreeBytes != null && space.installFreeBytes < space.installRequiredBytes) {
    parts.push(`drive ${space.installDrive} needs about ${formatSpace(space.installRequiredBytes)} free for the installation, but only ${formatSpace(space.installFreeBytes)} is free`);
  }
  if (!space.sameDrive && space.downloadFreeBytes != null && space.downloadFreeBytes < space.downloadRequiredBytes) {
    parts.push(`drive ${space.downloadDrive} needs about ${formatSpace(space.downloadRequiredBytes)} free for the downloaded setup file, but only ${formatSpace(space.downloadFreeBytes)} is free`);
  }
  if (!parts.length) return "Not enough free space for this update. Free up some space and try again.";
  return `Not enough free space: ${parts.join("; ")}. Free up space on that drive, then try again.`;
}

export default function SettingsAbout() {
  const isDesktop =
    typeof window !== "undefined" &&
    window.desktopAPI &&
    typeof window.desktopAPI.checkForUpdates === "function";

  const [currentVersion, setCurrentVersion] = useState(APP_VERSION);
  const [checking, setChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState(null);
  const [checkError, setCheckError] = useState("");
  const [checkedAt, setCheckedAt] = useState("");
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadedPath, setDownloadedPath] = useState(null);
  const [downloadVerified, setDownloadVerified] = useState(null);
  const [downloadError, setDownloadError] = useState("");
  const [downloadNotice, setDownloadNotice] = useState("");
  const [canceling, setCanceling] = useState(false);
  const [confirmInstall, setConfirmInstall] = useState(false);
  const [installing, setInstalling] = useState(false);
  const downloadTokenRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const autoOpenedRef = useRef(false);

  const cancelActiveDownload = () => {
    const token = downloadTokenRef.current;
    const api = window.desktopAPI;
    if (token && api && typeof api.cancelDownload === "function") {
      try { api.cancelDownload(token).catch(() => {}); } catch {}
    }
  };

  const closeUpdateModal = () => {
    if (installing) return;
    cancelActiveDownload();
    setConfirmInstall(false);
    setUpdateModalOpen(false);
  };

  useEffect(() => {
    if (!updateModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeUpdateModal();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [updateModalOpen, installing]);

  // Leaving this page while a download is running cancels it in the shell.
  useEffect(() => () => {
    const token = downloadTokenRef.current;
    const api = window.desktopAPI;
    if (token && api && typeof api.cancelDownload === "function") {
      try { api.cancelDownload(token).catch(() => {}); } catch {}
    }
  }, []);

  useEffect(() => {
    const api = window.desktopAPI;
    if (api && typeof api.getVersion === "function") {
      api.getVersion().then((v) => {
        if (v) setCurrentVersion(v);
      }).catch(() => {});
    }
  }, []);

  const handleCheckUpdates = async () => {
    const api = window.desktopAPI;
    if (!api || typeof api.checkForUpdates !== "function") {
      setCheckError("Update check is only available in the desktop app.");
      return;
    }
    setChecking(true);
    setCheckError("");
    setUpdateResult(null);
    setDownloadedPath(null);
    setDownloadVerified(null);
    setDownloadError("");
    setDownloadNotice("");
    setConfirmInstall(false);
    setInstalling(false);
    setDownloadProgress(0);
    try {
      const res = await api.checkForUpdates();
      setUpdateResult(res || null);
      setCheckedAt(new Date().toLocaleString());
      if (res) setUpdateModalOpen(true);
    } catch (e) {
      setCheckError(e?.message || "Failed to check for updates.");
    } finally {
      setChecking(false);
    }
  };

  // The signed-in update banner sends the user here with state.openUpdate.
  useEffect(() => {
    if (!location.state || !location.state.openUpdate || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    handleCheckUpdates();
    navigate("/settings/about", { replace: true, state: {} });
  }, [location.state]);

  const handleDownload = async () => {
    const api = window.desktopAPI;
    setDownloadError("");
    setDownloadNotice("");
    setConfirmInstall(false);
    setDownloadedPath(null);
    setDownloadVerified(null);
    if (!api || typeof api.downloadUpdate !== "function" || !updateResult?.downloadUrl) {
      const url = updateResult?.url;
      if (!url) return;
      try {
        if (api && typeof api.openExternal === "function") await api.openExternal(url);
        else window.open(url, "_blank", "noopener");
      } catch {
        window.open(url, "_blank", "noopener");
      }
      return;
    }
    // Check free space again right before downloading in case the disk filled up
    // after the update check.
    if (typeof api.getUpdateSpace === "function") {
      try {
        const space = await api.getUpdateSpace(updateResult.assetSize);
        if (space) {
          setUpdateResult((prev) => (prev ? { ...prev, space } : prev));
          if (!space.enough) {
            setDownloadError(describeSpaceProblem(space));
            return;
          }
        }
      } catch {}
    }
    const token = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
      ? crypto.randomUUID()
      : `dl-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    downloadTokenRef.current = token;
    setDownloading(true);
    setCanceling(false);
    setDownloadProgress(0);
    const unsub = typeof api.onUpdateProgress === "function"
      ? api.onUpdateProgress((p) => {
          if (!p || p.token !== token) return;
          if (p.total) setDownloadProgress(Math.round((p.received / p.total) * 100));
        })
      : null;
    try {
      const res = await api.downloadUpdate(updateResult.downloadUrl, updateResult.assetName, updateResult.assetDigest, token);
      if (res && res.ok) {
        setDownloadedPath(res.path);
        setDownloadVerified(Boolean(res.verified));
      } else if (res && res.canceled) {
        setDownloadProgress(0);
        setDownloadNotice("Download canceled.");
      } else setDownloadError((res && res.error) || "Download failed.");
    } catch (e) {
      setDownloadError(e?.message || "Download failed.");
    } finally {
      setDownloading(false);
      setCanceling(false);
      if (downloadTokenRef.current === token) downloadTokenRef.current = null;
      if (typeof unsub === "function") unsub();
    }
  };

  const handleCancelDownload = async () => {
    const api = window.desktopAPI;
    const token = downloadTokenRef.current;
    if (!token || !api || typeof api.cancelDownload !== "function") return;
    setCanceling(true);
    try {
      await api.cancelDownload(token);
    } catch (e) {
      setCanceling(false);
      setDownloadError(e?.message || "Could not cancel the download.");
    }
  };

  const handleInstallUpdate = async () => {
    const api = window.desktopAPI;
    if (!downloadedPath || !api || typeof api.installUpdate !== "function") return;
    setDownloadError("");
    // Check free space again before setup starts.
    if (typeof api.getUpdateSpace === "function") {
      try {
        const space = await api.getUpdateSpace(updateResult?.assetSize);
        if (space) {
          setUpdateResult((prev) => (prev ? { ...prev, space } : prev));
          if (!space.enough) {
            setConfirmInstall(false);
            setDownloadError(describeSpaceProblem(space));
            return;
          }
        }
      } catch {}
    }
    setConfirmInstall(false);
    setInstalling(true);
    try {
      const res = await api.installUpdate(downloadedPath);
      if (!res || !res.ok) {
        setInstalling(false);
        setDownloadError((res && res.error) || "Install failed.");
      }
    } catch (e) {
      setInstalling(false);
      setDownloadError(e?.message || "Install failed.");
    }
  };

  const spaceOk = !updateResult?.space || updateResult.space.enough;

  return (
    <div className="settings-content-card">
      <SettingsPageHeader
        icon={<Info size={18} />}
                 title="Settings / About"
      />

      <SettingsSection icon={<AppWindow size={16} />} title="Application" flush>
      <dl className="settings-detail-list">
        <div className="settings-detail-row">
          <dt>Application</dt>
          <dd>DOTr-Human Resource Information System</dd>
        </div>
        {currentVersion && (
          <div className="settings-detail-row">
            <dt>Version</dt>
            <dd>{currentVersion}</dd>
          </div>
        )}
        <div className="settings-detail-row">
          <dt>Description</dt>
          <dd>
            A human resource information system for managing personnel records,
            contract-of-service records, plantilla items, and related HR
            operations.
          </dd>
        </div>
      </dl>
      </SettingsSection>

      <SettingsSection
        icon={<RefreshCw size={16} />}
        title="Updates"
        description="Check GitHub for a newer release. Download it here (you can cancel anytime), then install it from this window."
      >
        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="settings-save-btn"
            onClick={handleCheckUpdates}
            disabled={checking || !isDesktop}
            title={!isDesktop ? "Only available in the desktop app" : undefined}
          >
            {checking ? "Checking…" : "Check for updates"}
          </button>
          {checkedAt && (
            <span style={{ fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
              Last checked: {checkedAt}
            </span>
          )}
        </div>

        {!isDesktop && (
          <p className="settings-field-hint" style={{ marginTop: "10px" }}>
            Update check is only available in the desktop app.
          </p>
        )}

        {checkError && <SettingsNotice tone="error">{checkError}</SettingsNotice>}

        {updateModalOpen && updateResult && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={closeUpdateModal}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1000,
              padding: "20px",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "640px",
                maxHeight: "90vh",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                background: "var(--bg-secondary, #ffffff)",
                border: "1px solid var(--border-color, #e2e8f0)",
                borderRadius: "14px",
                boxShadow: "0 16px 40px rgba(0,0,0,0.2)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "18px 20px",
                  borderBottom: "1px solid var(--border-color, #e2e8f0)",
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.15rem" }}>Update information</h3>
                  <p style={{ margin: "4px 0 0", color: "var(--text-muted, #5d6b7e)", fontSize: "0.85rem" }}>
                    {updateResult.updateAvailable
                      ? `A new version (${updateResult.latest}) is available. You are on ${updateResult.current}.`
                      : `You are up to date (version ${updateResult.current}).`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeUpdateModal}
                  disabled={installing}
                  aria-label="Close"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "var(--text-secondary, #475569)",
                    cursor: "pointer",
                    padding: "4px",
                    borderRadius: "6px",
                    fontSize: "18px",
                    lineHeight: 1,
                  }}
                >
                  ×
                </button>
              </div>
              <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                {updateResult.latest && (
                  <div className="settings-detail-row">
                    <dt>Latest version</dt>
                    <dd>
                      {updateResult.latest}
                      {updateResult.name ? ` — ${updateResult.name}` : ""}
                      {updateResult.publishedAt ? ` (${formatDate(updateResult.publishedAt)})` : ""}
                    </dd>
                  </div>
                )}
                {updateResult.space && (
                  <div className="settings-detail-row">
                    <dt>Required space</dt>
                    <dd>
                      {updateResult.space.sameDrive
                        ? `About ${formatSpace(updateResult.space.installRequiredBytes)} free on drive ${updateResult.space.installDrive} (installation and downloaded setup file). Free now: ${updateResult.space.installFreeBytes != null ? formatSpace(updateResult.space.installFreeBytes) : "unknown"}.`
                        : `About ${formatSpace(updateResult.space.installRequiredBytes)} free on drive ${updateResult.space.installDrive} for installation, plus ${formatSpace(updateResult.space.downloadRequiredBytes)} on drive ${updateResult.space.downloadDrive} for the download. Free now: ${updateResult.space.installFreeBytes != null ? formatSpace(updateResult.space.installFreeBytes) : "unknown"} on ${updateResult.space.installDrive}${updateResult.space.downloadFreeBytes != null ? ` and ${formatSpace(updateResult.space.downloadFreeBytes)} on ${updateResult.space.downloadDrive}` : ""}.`}
                    </dd>
                  </div>
                )}
                {updateResult.space && !updateResult.space.enough && (
                  <SettingsNotice tone="error">{describeSpaceProblem(updateResult.space)}</SettingsNotice>
                )}
                {updateResult.notes && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "12px",
                      borderRadius: "8px",
                      background: "var(--bg-tertiary, #eef1f5)",
                      border: "1px solid var(--border-color, #e2e8f0)",
                      maxHeight: "320px",
                      overflow: "auto",
                      fontSize: "13px",
                      lineHeight: 1.5,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {updateResult.notes}
                  </div>
                )}
                <p style={{ marginTop: "8px", fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
                  Next: click Download update. You can cancel the download while it runs. After it finishes, click Install now. Setup installs the update over the existing installation (your database is kept), then offers to launch DOTr HRIS again. Database migrations run automatically when the backend restarts, so no manual migration step is needed.
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  padding: "14px 20px",
                  borderTop: "1px solid var(--border-color, #e2e8f0)",
                  background: "var(--bg-tertiary, #eef1f5)",
                }}
              >
                {downloading && (
                  <div style={{ width: "100%" }}>
                    <div style={{ height: "6px", background: "var(--border-color, #e2e8f0)", borderRadius: "999px", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${downloadProgress}%`, background: "var(--primary-color, #2563eb)", transition: "width 0.2s ease" }} />
                    </div>
                    <span style={{ fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
                      {canceling ? "Canceling…" : `Downloading… ${downloadProgress}%`}
                    </span>
                  </div>
                )}
                {downloadNotice && !downloading && (
                  <p style={{ fontSize: "13px", color: "var(--text-muted, #5d6b7e)", margin: 0 }}>{downloadNotice}</p>
                )}
                {installing && (
                  <p style={{ fontSize: "13px", color: "var(--text-secondary, #475569)", margin: 0 }}>
                    Setup is starting. DOTr HRIS closes when setup begins copying files. Use the setup window to finish, then launch DOTr HRIS to use the new version.
                  </p>
                )}
                {downloadError && (
                  <p style={{ fontSize: "13px", color: "#b91c1c", margin: 0 }}>{downloadError}</p>
                )}
                {downloadedPath && (
                  <p style={{ fontSize: "12px", color: "var(--text-muted, #5d6b7e)", margin: 0 }}>Downloaded to {downloadedPath}</p>
                )}
                {downloadedPath && downloadVerified === true && (
                  <p style={{ fontSize: "12px", color: "#15803d", margin: 0 }}>SHA-256 checksum verified.</p>
                )}
                {downloadedPath && downloadVerified === false && (
                  <p style={{ fontSize: "12px", color: "#b45309", margin: 0 }}>
                    This release published no checksum; install only if you trust the source.
                  </p>
                )}
                {confirmInstall && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--border-color, #e2e8f0)", background: "var(--bg-secondary, #ffffff)" }}>
                    <span style={{ fontSize: "13px", color: "var(--text-primary, #0f172a)" }}>
                      Install version {updateResult.latest} now? Windows will ask for permission. Setup will close DOTr HRIS when it starts copying files, then you can launch DOTr HRIS again from the setup window.
                    </span>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px" }}>
                      <button type="button" className="settings-save-btn" onClick={() => setConfirmInstall(false)} style={{ background: "transparent", color: "var(--text-primary, #0f172a)" }}>
                        Cancel
                      </button>
                      <button type="button" className="settings-save-btn" onClick={handleInstallUpdate} disabled={!spaceOk} title={!spaceOk ? "Not enough free space for this update" : undefined}>
                        Install now
                      </button>
                    </div>
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px" }}>
                  {downloading && (
                    <button type="button" className="settings-save-btn" onClick={handleCancelDownload} disabled={canceling} style={{ background: "transparent", color: "var(--text-primary, #0f172a)" }}>
                      {canceling ? "Canceling…" : "Cancel download"}
                    </button>
                  )}
                  {updateResult.updateAvailable && !downloadedPath && !downloading && !installing && (
                    <button type="button" className="settings-save-btn" onClick={handleDownload} disabled={!spaceOk} title={!spaceOk ? "Not enough free space for this update" : undefined}>
                      Download update
                    </button>
                  )}
                  {downloadedPath && !downloading && !confirmInstall && !installing && (
                    <button type="button" className="settings-save-btn" onClick={() => setConfirmInstall(true)} disabled={!spaceOk} title={!spaceOk ? "Not enough free space for this update" : undefined}>
                      Install now
                    </button>
                  )}
                  {updateResult.url && !downloading && !installing && (
                    <button type="button" className="settings-save-btn" onClick={async () => { const api = window.desktopAPI; if (api?.openExternal) await api.openExternal(updateResult.url); else window.open(updateResult.url, "_blank", "noopener"); }} style={{ background: "transparent", color: "var(--text-primary, #0f172a)" }}>
                      Open release page
                    </button>
                  )}
                  <button type="button" className="settings-save-btn" onClick={closeUpdateModal} disabled={installing} style={{ background: "transparent", color: "var(--text-primary, #0f172a)" }}>
                    Later
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </SettingsSection>
    </div>
  );
}