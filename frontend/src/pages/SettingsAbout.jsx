import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, AppWindow, CheckCircle2, HardDrive, Info, RefreshCw } from "lucide-react";
import {
  SettingsNotice,
  SettingsPageHeader,
  SettingsSection,
} from "../components/settings/SettingsBlocks";
import BugReportSection from "../components/settings/BugReportSection";
import {
  applyUpdateCheckResult,
  cancelActiveDownload,
  describeSpaceProblem,
  formatSpace,
  installDownloadedUpdate,
  startDownload,
  useUpdateDownload,
} from "../utils/updateDownloadStore";
import "../styles/pages/Settings.css";

// Version comes from the project configuration; only show it when it is a
// real value (the default "0.0.0" from npm init is not meaningful).
const APP_VERSION = (import.meta.env.VITE_APP_VERSION || "").trim() || null;

// Styled free-space indicator for the update modal. Each drive gets its own
// row with the needed size, the free size and a bar that shows how much of
// the free space the update needs. The bar turns red when the drive is short.
function UpdateSpaceMeter({ space }) {
  const enough = Boolean(space.enough);
  const drives = [
    {
      key: "install",
      drive: space.installDrive,
      label: space.sameDrive
        ? "Installation + downloaded setup file"
        : "Installation",
      required: Number(space.installRequiredBytes) || 0,
      free: space.installFreeBytes,
    },
  ];
  if (!space.sameDrive) {
    drives.push({
      key: "download",
      drive: space.downloadDrive,
      label: "Downloaded setup file",
      required: Number(space.downloadRequiredBytes) || 0,
      free: space.downloadFreeBytes,
    });
  }
  const StatusIcon = enough ? CheckCircle2 : AlertCircle;
  return (
    <div className={`update-space-card${enough ? "" : " update-space-card--low"}`}>
      <div className="update-space-card-head">
        <span className={`update-space-pill ${enough ? "update-space-pill--ok" : "update-space-pill--low"}`}>
          <StatusIcon size={13} aria-hidden="true" />
          {enough ? "Enough free space" : "Not enough free space"}
        </span>
      </div>
      {drives.map((item) => {
        const freeKnown = item.free != null && Number.isFinite(Number(item.free));
        const free = freeKnown ? Number(item.free) : 0;
        const short = freeKnown && free < item.required;
        // Share of the free space that the update needs (capped at 100%).
        const pct = free > 0 ? Math.min(100, Math.round((item.required / free) * 100)) : 0;
        return (
          <div className="update-space-drive" key={item.key}>
            <div className="update-space-drive-top">
              <span className="update-space-drive-title">
                <HardDrive size={14} aria-hidden="true" />
                Drive {item.drive}
                <span className="update-space-drive-sub">{item.label}</span>
              </span>
              <span className="update-space-figures">
                <span className="update-space-figure">
                  <em>Needs</em> <strong>{formatSpace(item.required)}</strong>
                </span>
                <span className="update-space-figure">
                  <em>Free</em> <strong>{freeKnown ? formatSpace(free) : "Unknown"}</strong>
                </span>
              </span>
            </div>
            <div
              className="update-space-bar"
              role="progressbar"
              aria-label={`Drive ${item.drive} free space needed`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <span
                className={`update-space-fill${short || !freeKnown ? " update-space-fill--low" : ""}`}
                style={{ width: `${pct}%`, minWidth: pct > 0 ? "6px" : 0 }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return value;
  }
}

export default function SettingsAbout() {
  const isDesktop =
    typeof window !== "undefined" &&
    window.desktopAPI &&
    typeof window.desktopAPI.checkForUpdates === "function";

  const {
    updateResult,
    downloading,
    progress: downloadProgress,
    downloadedPath,
    downloadVerified,
    downloadError,
    downloadNotice,
    canceling,
    installing,
  } = useUpdateDownload();

  const [currentVersion, setCurrentVersion] = useState(APP_VERSION);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const [checkedAt, setCheckedAt] = useState("");
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [confirmInstall, setConfirmInstall] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const autoOpenedRef = useRef(false);

  // Closing the modal only hides it. A running download keeps going in the
  // shell, and the update button on this page shows its progress.
  const closeUpdateModal = () => {
    if (installing) return;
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
    if (downloading || installing) {
      setUpdateModalOpen(true);
      return;
    }
    setChecking(true);
    setCheckError("");
    setConfirmInstall(false);
    try {
      const res = await api.checkForUpdates();
      applyUpdateCheckResult(res);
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
    if (updateResult) setUpdateModalOpen(true);
    else handleCheckUpdates();
    navigate("/settings/about", { replace: true, state: {} });
  }, [location.state]);

  const handleDownload = async () => {
    const api = window.desktopAPI;
    setCheckError("");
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
    await startDownload(updateResult);
  };

  const handleCancelDownload = async () => {
    await cancelActiveDownload();
  };

  const handleInstallUpdate = async () => {
    await installDownloadedUpdate();
    setConfirmInstall(false);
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
        description="Check GitHub for a newer release. Download it here; the download keeps running if you close this window. After it finishes, install it from this window."
      >
        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="settings-save-btn"
            onClick={handleCheckUpdates}
            disabled={checking || !isDesktop || downloading || installing || canceling}
            title={!isDesktop ? "Only available in the desktop app" : undefined}
          >
            {checking ? "Checking…" : "Check for updates"}
          </button>
          {updateResult && updateResult.updateAvailable && (
            downloading ? (
              <button
                type="button"
                className="settings-save-btn"
                onClick={() => setUpdateModalOpen(true)}
              >
                {`Downloading… ${downloadProgress}%`}
              </button>
            ) : installing ? (
              <button type="button" className="settings-save-btn" disabled>
                Installing…
              </button>
            ) : downloadedPath ? (
              <button
                type="button"
                className="settings-save-btn"
                onClick={() => {
                  setUpdateModalOpen(true);
                  setConfirmInstall(true);
                }}
                disabled={!spaceOk}
                title={!spaceOk ? "Not enough free space for this update" : undefined}
              >
                Install update
              </button>
            ) : (
              <button
                type="button"
                className="settings-save-btn"
                onClick={handleDownload}
                disabled={!spaceOk}
                title={!spaceOk ? "Not enough free space for this update" : undefined}
              >
                Download update
              </button>
            )
          )}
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
        {downloadError && !updateModalOpen && (
          <SettingsNotice tone="error">{downloadError}</SettingsNotice>
        )}
        {downloadNotice && !updateModalOpen && !downloading && (
          <SettingsNotice tone="info">{downloadNotice}</SettingsNotice>
        )}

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
                  <div className="settings-detail-row settings-detail-row--space">
                    <dt>Required space</dt>
                    <dd>
                      <UpdateSpaceMeter space={updateResult.space} />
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
                  Next: click Download update. You can close this window while it downloads; the download keeps running and you can open this window again to see progress. You can cancel the download while it runs. After it finishes, click Install now. Setup installs the update over the existing installation (your database is kept), then offers to launch DOTr HRIS again. Database migrations run automatically when the backend restarts, so no manual migration step is needed.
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

      <BugReportSection />
    </div>
  );
}
