import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, AppWindow, CheckCircle2, HardDrive, Info, Network, RefreshCw } from "lucide-react";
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
import { parseReleaseNotes } from "../utils/releaseNotes";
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

function renderNoteSpans(spans) {
  return spans.map((span, index) => {
    if (span.type === "bold") return <strong key={index}>{span.text}</strong>;
    if (span.type === "code") return <code key={index}>{span.text}</code>;
    return span.text;
  });
}

function ReleaseNotes({ text }) {
  return (
    <div className="update-release-notes">
      {parseReleaseNotes(text).map((block, blockIndex) => {
        if (block.type === "list") {
          return (
            <ul key={blockIndex}>
              {block.items.map((item, itemIndex) => (
                <li
                  key={itemIndex}
                  style={{
                    marginLeft: item.depth ? `${item.depth * 18}px` : 0,
                    listStyleType: item.depth ? "circle" : "disc",
                  }}
                >
                  {renderNoteSpans(item.spans)}
                </li>
              ))}
            </ul>
          );
        }
        return <p key={blockIndex}>{renderNoteSpans(block.spans)}</p>;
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

function ConnectionRow({ label, children }) {
  return (
    <div className="settings-detail-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function describeTailscale(ts) {
  if (!ts) return "";
  if (!ts.installed) return "Not installed on this PC.";
  if (ts.state === "Running") {
    const self = ts.selfAddress ? ` (${ts.selfAddress})` : "";
    return ts.foundUrl
      ? `Connected${self}; HRIS server found at ${ts.foundUrl}.`
      : `Connected${self}; no HRIS server answered on the tailnet (${ts.peersOnline} online peer(s)).`;
  }
  return ts.state
    ? `Installed but not connected (${ts.state}). Sign in from the Tailscale tray icon.`
    : "Installed, but Tailscale did not report a status. Check that the Tailscale service is running.";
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
  const [connection, setConnection] = useState(null);
  const [connectionTest, setConnectionTest] = useState(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const isClientDesktop = Boolean(
    typeof window !== "undefined" &&
    window.desktopAPI?.isElectron &&
    window.desktopAPI?.serverUrl,
  );
  const location = useLocation();
  const navigate = useNavigate();
  const autoOpenedRef = useRef(false);

  useEffect(() => {
    const api = window.desktopAPI;
    if (api && typeof api.getVersion === "function") {
      api.getVersion().then((v) => {
        if (v) setCurrentVersion(v);
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const api = window.desktopAPI;
    if (!isClientDesktop || typeof api?.getConnectionInfo !== "function") return;
    let cancelled = false;
    api.getConnectionInfo().then((info) => {
      if (!cancelled) setConnection(info);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [isClientDesktop]);

  const handleTestConnection = async () => {
    const api = window.desktopAPI;
    if (!api || typeof api.testConnection !== "function") return;
    setTestingConnection(true);
    setConnectionError("");
    try {
      setConnectionTest(await api.testConnection());
    } catch (e) {
      setConnectionError(e?.message || "The connection test did not run.");
    } finally {
      setTestingConnection(false);
    }
  };

  const showLanIsolationHint = Boolean(
    connectionTest?.address?.reachable &&
    !connectionTest?.lan?.foundUrl &&
    (connectionTest?.path?.kind === "lan" || connectionTest?.path?.kind === "hotspot"),
  );
  const showTailscaleHint = Boolean(
    connectionTest?.tailscale?.foundUrl && connectionTest?.path?.kind !== "tailscale",
  );

  const handleCheckUpdates = async () => {
    const api = window.desktopAPI;
    if (!api || typeof api.checkForUpdates !== "function") {
      setCheckError("Update check is only available in the desktop app.");
      return;
    }
    if (downloading || installing) return;
    setChecking(true);
    setCheckError("");
    try {
      const res = await api.checkForUpdates();
      applyUpdateCheckResult(res);
      setCheckedAt(new Date().toLocaleString());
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
    if (!updateResult) handleCheckUpdates();
    navigate("/settings/about", { replace: true, state: {} });
  }, [location.state]);

  const handleCancelDownload = async () => {
    await cancelActiveDownload();
  };

  const spaceOk = !updateResult?.space || updateResult.space.enough;
  const hasUpdate = Boolean(updateResult?.updateAvailable);

  const handleUpdateAction = async () => {
    if (checking || downloading || installing || canceling) return;
    if (!hasUpdate) {
      await handleCheckUpdates();
      return;
    }
    if (!spaceOk) return;
    if (downloadedPath) {
      await installDownloadedUpdate();
      return;
    }
    await startDownload(updateResult);
  };

  const primaryLabel = downloading
    ? `Downloading… ${downloadProgress}%`
    : installing
      ? "Installing…"
      : downloadedPath
        ? "Install update"
        : hasUpdate
          ? "Download update"
          : checking
            ? "Checking…"
            : "Check for updates";
  const primaryDisabled =
    !isDesktop || checking || downloading || installing || canceling || (hasUpdate && !spaceOk);
  const primaryTitle = !isDesktop
    ? "Only available in the desktop app"
    : hasUpdate && !spaceOk
      ? "Not enough free space for this update"
      : undefined;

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
        description="Check GitHub for the latest release, download it here, then install it. A download keeps running if you leave this page."
      >
        <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="settings-save-btn"
            onClick={handleUpdateAction}
            disabled={primaryDisabled}
            title={primaryTitle}
          >
            {primaryLabel}
          </button>
          {downloading && (
            <button
              type="button"
              className="settings-save-btn"
              onClick={handleCancelDownload}
              disabled={canceling}
              style={{ background: "transparent", color: "var(--text-primary, #0f172a)" }}
            >
              {canceling ? "Canceling…" : "Cancel download"}
            </button>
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
        {downloadError && <SettingsNotice tone="error">{downloadError}</SettingsNotice>}
        {downloadNotice && !downloading && (
          <SettingsNotice tone="info">{downloadNotice}</SettingsNotice>
        )}

        {updateResult && (
          <div
            style={{
              marginTop: "14px",
              padding: "14px",
              borderRadius: "10px",
              border: "1px solid var(--border-color, #e2e8f0)",
              background: "var(--bg-tertiary, #f7f9fc)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary, #475569)" }}>
              {updateResult.updateAvailable
                ? `A new version (${updateResult.latest}) is available. You are on ${updateResult.current}.`
                : `You are up to date (version ${updateResult.current}).`}
            </p>
            {updateResult.latest && (
              <div className="settings-detail-row settings-detail-row--update">
                <dt>Latest version</dt>
                <dd>
                  {updateResult.latest}
                  {updateResult.name ? ` — ${updateResult.name}` : ""}
                  {updateResult.publishedAt ? ` (${formatDate(updateResult.publishedAt)})` : ""}
                </dd>
              </div>
            )}
            {updateResult.space && (
              <div className="settings-detail-row settings-detail-row--update settings-detail-row--space">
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
              <div className="update-release-notes-wrap">
                <ReleaseNotes text={updateResult.notes} />
              </div>
            )}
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
            {hasUpdate && !downloadedPath && (
              <p style={{ margin: 0, fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
                Download the update here, then install it from this page. The download keeps running if you leave this page, and you can come back to see progress or cancel it.
              </p>
            )}
            {installing && (
              <p style={{ fontSize: "13px", color: "var(--text-secondary, #475569)", margin: 0 }}>
                Setup is starting. DOTr HRIS closes when setup begins copying files. Use the setup window to finish, then launch DOTr HRIS to use the new version.
              </p>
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
            {downloadedPath && !downloading && !installing && (
              <p style={{ margin: 0, fontSize: "12px", color: "var(--text-muted, #5d6b7e)" }}>
                Click Install update to finish. Windows will ask for permission. Setup will close DOTr HRIS when it starts copying files, then you can launch DOTr HRIS again from the setup window.
              </p>
            )}
          </div>
        )}
      </SettingsSection>

      {isClientDesktop && (
        <SettingsSection
          icon={<Network size={16} />}
          title="Server connection"
          description="How this PC reaches the HRIS server. The test checks every path without switching or disabling the connection in use."
          actions={
            <button
              type="button"
              className="settings-save-btn settings-save-btn--ghost"
              onClick={handleTestConnection}
              disabled={testingConnection}
            >
              {testingConnection ? "Testing…" : "Test connection"}
            </button>
          }
          flush
        >
          <dl className="settings-detail-list">
            <ConnectionRow label="Connected via">
              {connection?.path?.label || "Checking…"}
            </ConnectionRow>
            <ConnectionRow label="Network interface">
              {connection?.path?.detail || "—"}
            </ConnectionRow>
            <ConnectionRow label="Address source">
              {connection
                ? `${connection.methodLabel} · ${connection.serverUrl || "no address"}`
                : "Checking…"}
            </ConnectionRow>
            {connection?.localAddresses?.length > 0 && (
              <ConnectionRow label="This PC">
                {connection.localAddresses.join(", ")}
              </ConnectionRow>
            )}
          </dl>

          {connectionError && <SettingsNotice tone="error">{connectionError}</SettingsNotice>}

          {connectionTest && (
            <>
              <dl className="settings-detail-list" style={{ marginTop: "12px" }}>
                <ConnectionRow label="Current address">
                  {connectionTest.address?.reachable
                    ? `Reachable (${connectionTest.address.url}).`
                    : "No answer from /api/health."}
                </ConnectionRow>
                <ConnectionRow label="LAN broadcast">
                  {connectionTest.lan?.foundUrl
                    ? `Server found at ${connectionTest.lan.foundUrl}.`
                    : "No broadcast received on UDP 41234."}
                </ConnectionRow>
                <ConnectionRow label="Tailscale">
                  {describeTailscale(connectionTest.tailscale)}
                </ConnectionRow>
              </dl>
              {showLanIsolationHint && (
                <SettingsNotice tone="info">
                  The address answers but its LAN broadcast was not received: the Wi-Fi access point may block broadcast (AP isolation), or the server&apos;s broadcast is off. The saved address still works.
                </SettingsNotice>
              )}
              {showTailscaleHint && (
                <SettingsNotice tone="info">
                  Tailscale can reach the HRIS server too. You can use its Tailscale address from any network; LAN and hotspot stay available as fallback.
                </SettingsNotice>
              )}
            </>
          )}
        </SettingsSection>
      )}

      <BugReportSection />
    </div>
  );
}
