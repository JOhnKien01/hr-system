import { useEffect, useState } from "react";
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
    try {
      const res = await api.checkForUpdates();
      setUpdateResult(res || null);
      setCheckedAt(new Date().toLocaleString());
    } catch (e) {
      setCheckError(e?.message || "Failed to check for updates.");
    } finally {
      setChecking(false);
    }
  };

  const handleDownload = async () => {
    const api = window.desktopAPI;
    const url = updateResult?.url;
    if (!url) return;
    try {
      if (api && typeof api.openExternal === "function") await api.openExternal(url);
      else window.open(url, "_blank", "noopener");
    } catch {
      window.open(url, "_blank", "noopener");
    }
  };

  return (
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">About</h2>
      </div>

      <dl className="settings-about-list">
        <div className="settings-about-row">
          <dt>Application</dt>
          <dd>DOTr-Human Resource Information System</dd>
        </div>
        {currentVersion && (
          <div className="settings-about-row">
            <dt>Version</dt>
            <dd>{currentVersion}</dd>
          </div>
        )}
        <div className="settings-about-row">
          <dt>Description</dt>
          <dd>
            A human resource information system for managing personnel records,
            contract-of-service records, plantilla items, and related HR
            operations.
          </dd>
        </div>
      </dl>

      <div style={{ marginTop: "20px" }}>
        <h3 className="settings-content-title" style={{ fontSize: "16px" }}>
          Updates
        </h3>
        <p className="settings-content-description" style={{ marginBottom: "12px" }}>
          Check GitHub for a newer release. Updates are downloaded manually and
          installed over the existing installation.
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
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
          <p style={{ marginTop: "8px", fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
            Update check is only available in the desktop app.
          </p>
        )}

        {checkError && (
          <p style={{ marginTop: "8px", fontSize: "13px", color: "#b91c1c" }}>
            {checkError}
          </p>
        )}

        {updateResult && (
          <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
            {updateResult.updateAvailable ? (
              <div className="settings-info-notice" style={{ background: "#fef3c7", borderColor: "#fcd34d" }}>
                <p className="settings-info-notice-text" style={{ color: "#92400e" }}>
                  A new version ({updateResult.latest}) is available. You are on {updateResult.current}.
                </p>
              </div>
            ) : (
              <div className="settings-info-notice">
                <p className="settings-info-notice-text">
                  You are up to date (version {updateResult.current}).
                </p>
              </div>
            )}

            {updateResult.latest && (
              <div className="settings-about-row">
                <dt>Latest version</dt>
                <dd>
                  {updateResult.latest}
                  {updateResult.name ? ` — ${updateResult.name}` : ""}
                  {updateResult.publishedAt ? ` (${formatDate(updateResult.publishedAt)})` : ""}
                </dd>
              </div>
            )}

            {updateResult.updateAvailable && updateResult.url && (
              <div>
                <button type="button" className="settings-save-btn" onClick={handleDownload}>
                  Download update
                </button>
              </div>
            )}

            {updateResult.notes && (
              <div
                style={{
                  marginTop: "8px",
                  padding: "12px",
                  borderRadius: "8px",
                  background: "var(--bg-tertiary, #eef1f5)",
                  border: "1px solid var(--border-color, #e2e8f0)",
                  maxHeight: "240px",
                  overflow: "auto",
                  fontSize: "13px",
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                }}
              >
                {updateResult.notes}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}