import "../styles/pages/Settings.css";

// Version comes from the project configuration; only show it when it is a
// real value (the default "0.0.0" from npm init is not meaningful).
const APP_VERSION = (import.meta.env.VITE_APP_VERSION || "").trim() || null;

export default function SettingsAbout() {
  return (
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">About</h2>
        <p className="settings-content-description">
          Application information for the DOTr-Human Resource Information System.
        </p>
      </div>

      <dl className="settings-about-list">
        <div className="settings-about-row">
          <dt>Application</dt>
          <dd>DOTr-Human Resource Information System</dd>
        </div>
        {APP_VERSION && (
          <div className="settings-about-row">
            <dt>Version</dt>
            <dd>{APP_VERSION}</dd>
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
    </div>
  );
}
