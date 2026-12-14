import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileCog,
  RefreshCw,
  Server,
  ServerCog,
  Settings2,
} from "lucide-react";

import { getAdminConfiguration, testAdminDatabaseConnection } from "../api/adminApi";
import {
  SettingsNotice,
  SettingsPageHeader,
  SettingsSection,
} from "../components/settings/SettingsBlocks";

import "../styles/pages/Settings.css";

// Read-only view of how this install is wired: which build answers, where its
// configuration file lives, what the database says, and whether the Windows
// service is running. Nothing here may show a password or a secret - the API
// does not return one.
const SERVICE_LABEL = {
  running: "Running",
  stopped: "Stopped",
  "start-pending": "Starting",
  "stop-pending": "Stopping",
  "not-installed": "Not installed on this computer",
  unavailable: "Not available on this platform",
  unknown: "Unknown",
};

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}

function formatUptime(seconds) {
  if (!Number.isFinite(Number(seconds))) return "—";
  const total = Math.max(0, Math.round(Number(seconds)));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function Row({ label, children }) {
  return (
    <div className="settings-detail-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function StatusLine({ ok, children }) {
  return (
    <span className={`settings-status${ok === false ? " settings-status--warn" : ""}`}>
      {ok === false ? <AlertTriangle size={14} aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
      <span>{children}</span>
    </span>
  );
}

export default function SettingsConfiguration() {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setConfig(await getAdminConfiguration());
    } catch (err) {
      setLoadError(err?.message || "Failed to load the configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleTestDatabase = async () => {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await testAdminDatabaseConnection());
    } catch (err) {
      setTestResult({ ok: false, error: err?.message || "The test did not run." });
    } finally {
      setTesting(false);
    }
  };

  const database = config?.database || null;
  const service = config?.service || null;
  const configuration = config?.configuration || null;

  return (
    <div className="settings-content-card">
      <SettingsPageHeader
        icon={<ServerCog size={18} />}
        title="Configuration"
        description="How this installation is set up. These values come from the configuration file the backend service reads. Change them on the server, then restart the HRIS-Backend service."
        actions={
          <button
            type="button"
            className="settings-save-btn settings-save-btn--ghost"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </button>
        }
      />

      {loading && (
        <div className="settings-loading" role="status">
          Loading configuration…
        </div>
      )}

      {!loading && loadError && (
        <SettingsNotice tone="error">
          {loadError}{" "}
          <button type="button" className="settings-link-btn" onClick={load}>
            Try again
          </button>
        </SettingsNotice>
      )}

      {!loading && !loadError && config && (
        <>
          <SettingsSection
            icon={<Settings2 size={16} />}
            title="Application"
            description="Which build answers, on which port and how long it has been running."
            flush
          >
            <dl className="settings-detail-list">
              <Row label="Version">{config.application?.version || "Unknown (no APP_VERSION in the configuration)"}</Row>
              <Row label="Environment">{config.application?.environment || "—"}</Row>
              <Row label="Running since">{formatDateTime(config.application?.startedAt)}</Row>
              <Row label="Uptime">{formatUptime(config.application?.uptimeSeconds)}</Row>
              <Row label="Backend port">{config.backend?.port ?? "—"}</Row>
              <Row label="Configuration file">{config.backend?.envFile || "Not set (ENV_FILE is empty)"}</Row>
            </dl>
          </SettingsSection>

          <SettingsSection
            icon={<Database size={16} />}
            title="Database"
            description="The server this backend writes to. The password is never shown."
            actions={
              <button
                type="button"
                className="settings-save-btn settings-save-btn--ghost"
                onClick={handleTestDatabase}
                disabled={testing}
              >
                {testing ? "Testing…" : "Test connection"}
              </button>
            }
            footer={
              testResult ? (
                <div
                  className={`settings-config-result${testResult.ok ? "" : " settings-config-result--warn"}`}
                  role="status"
                >
                  {testResult.ok
                    ? `Connected in ${testResult.latencyMs} ms${testResult.serverVersion ? ` · MySQL ${testResult.serverVersion}` : ""}`
                    : testResult.error || "The database did not answer."}
                </div>
              ) : (
                <span className="settings-save-bar-hint">
                  The test asks the backend to run one query, then reports the time it took.
                </span>
              )
            }
            flush
          >
            <dl className="settings-detail-list">
              <Row label="Server">{`${database?.host || "—"}:${database?.port ?? "—"}`}</Row>
              <Row label="Database">{database?.name || "—"}</Row>
              <Row label="User">{database?.user || "—"}</Row>
              <Row label="Password">Hidden</Row>
              <Row label="Connection">
                {database?.connected ? (
                  <StatusLine ok>
                    Connected{database.serverVersion ? ` · MySQL ${database.serverVersion}` : ""}
                  </StatusLine>
                ) : (
                  <StatusLine ok={false}>{database?.error || "Not reachable"}</StatusLine>
                )}
              </Row>
              <Row label="Last migration">
                {database?.schema?.lastMigration
                  ? `${database.schema.lastMigration.filename} (${formatDateTime(database.schema.lastMigration.appliedAt)})`
                  : "No migration recorded"}
              </Row>
            </dl>
          </SettingsSection>

          <SettingsSection
            icon={<FileCog size={16} />}
            title="Configuration File"
            description="The marker file the setup wrote. It records the format version and which build wrote it."
            flush
          >
            <dl className="settings-detail-list">
              <Row label="Format version">
                {configuration?.available
                  ? configuration.version ?? "—"
                  : "No marker file (written by the next setup run)"}
              </Row>
              <Row label="Written">{formatDateTime(configuration?.writtenAt)}</Row>
              <Row label="Matches this build">
                {configuration?.appVersionMatches === null || configuration?.appVersionMatches === undefined
                  ? "Cannot tell"
                  : configuration.appVersionMatches
                    ? "Yes"
                    : `No (file says ${configuration.appVersion || "unknown"}, this backend is ${config.application?.version || "unknown"})`}
              </Row>
              {(configuration?.pendingKeys || []).length > 0 && (
                <Row label="Needs a value">{configuration.pendingKeys.join(", ")}</Row>
              )}
            </dl>
          </SettingsSection>

          <SettingsSection
            icon={<Server size={16} />}
            title="Backend Service"
            description="The Windows service that keeps the API running."
            flush
          >
            <dl className="settings-detail-list">
              <Row label="Service name">{service?.name || "HRIS-Backend"}</Row>
              <Row label="Status">
                <StatusLine ok={service?.status === "running"}>
                  {SERVICE_LABEL[service?.status] || service?.status || "Unknown"}
                </StatusLine>
              </Row>
              {service?.detail && <Row label="Note">{service.detail}</Row>}
            </dl>
          </SettingsSection>

          <SettingsNotice tone="info">
            This page only reads. To change the database, the port or a secret, edit the
            configuration file on the server and restart the service. On a client computer the
            backend and database belong to the server, so these values describe the server.
          </SettingsNotice>
        </>
      )}
    </div>
  );
}
