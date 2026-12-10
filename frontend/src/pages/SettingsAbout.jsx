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
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  useEffect(() => {
    if (!updateModalOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setUpdateModalOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [updateModalOpen]);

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
      if (res) setUpdateModalOpen(true);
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

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px", alignItems: "center" }}>
          <button
            type="button"
            className="settings-save-btn"
            onClick={handleCheckUpdates}
            disabled={checking || !isDesktop}
            title={!isDesktop ? "Only available in the desktop app" : undefined}
          >
            {checking ? "Checking…" : "Check for updates"}
          </button>
          <button
            type="button"
            className="settings-save-btn"
            onClick={async () => {
              if (!updateResult) await handleCheckUpdates();
              setUpdateModalOpen(true);
            }}
            disabled={checking || !isDesktop}
            title={!isDesktop ? "Only available in the desktop app" : undefined}
          >
            View update info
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

        {updateModalOpen && updateResult && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setUpdateModalOpen(false)}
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
                  onClick={() => setUpdateModalOpen(false)}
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
                  <div className="settings-about-row">
                    <dt>Latest version</dt>
                    <dd>
                      {updateResult.latest}
                      {updateResult.name ? ` — ${updateResult.name}` : ""}
                      {updateResult.publishedAt ? ` (${formatDate(updateResult.publishedAt)})` : ""}
                    </dd>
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
                  Next: download the installer and run it over your existing installation (your database is preserved). Database migrations run automatically when the backend restarts, so no manual migration step is needed.
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: "8px",
                  padding: "14px 20px",
                  borderTop: "1px solid var(--border-color, #e2e8f0)",
                  background: "var(--bg-tertiary, #eef1f5)",
                }}
              >
                {updateResult.updateAvailable && updateResult.url && (
                  <button type="button" className="settings-save-btn" onClick={handleDownload}>
                    Download update
                  </button>
                )}
                <button type="button" className="settings-save-btn" onClick={() => setUpdateModalOpen(false)} style={{ background: "transparent", color: "var(--text-primary, #0f172a)" }}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}