import { useEffect, useState } from "react";
import {
  getRetirementSettings,
  updateRetirementSettings,
} from "../api/retirementSettingsApi";
import { showSuccess, showError } from "../utils/toast";
import SaveButton from "../components/SaveButton";

import "../styles/pages/Settings.css";

function formatTime(value) {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return value;
  const [h, m] = value.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

export default function SettingsRetirement() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [grace, setGrace] = useState(0);
  const [executionTime, setExecutionTime] = useState("00:00");
  const [timezone, setTimezone] = useState("Asia/Manila");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [updatedBy, setUpdatedBy] = useState(null);

  // Snapshot of the last saved values, used to detect unsaved changes.
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getRetirementSettings();
        if (cancelled) return;
        setEnabled(Boolean(data.enabled));
        setGrace(Number(data.grace_period_days ?? 0));
        setExecutionTime(data.execution_time || "00:00");
        setTimezone(data.timezone || "Asia/Manila");
        setUpdatedAt(data.updated_at || null);
        setUpdatedBy(data.updated_by || null);
        setError("");
        setSaved({
          enabled: Boolean(data.enabled),
          grace: Number(data.grace_period_days ?? 0),
          executionTime: data.execution_time || "00:00",
          timezone: data.timezone || "Asia/Manila",
        });
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load retirement settings.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty =
    saved !== null &&
    (enabled !== saved.enabled ||
      Number(grace) !== saved.grace ||
      executionTime !== saved.executionTime ||
      timezone !== saved.timezone);

  const handleSave = async () => {
    setSaving(true);
    setSaveFailed(false);
    setError("");
    setSuccess("");
    try {
      const data = await updateRetirementSettings({
        enabled,
        grace_period_days: Number(grace),
        execution_time: executionTime,
        timezone,
      });
      setEnabled(Boolean(data.enabled));
      setGrace(Number(data.grace_period_days ?? 0));
      setExecutionTime(data.execution_time || "00:00");
      setTimezone(data.timezone || "Asia/Manila");
      setUpdatedAt(data.updated_at || null);
      setUpdatedBy(data.updated_by || null);
      setSaved({
        enabled: Boolean(data.enabled),
        grace: Number(data.grace_period_days ?? 0),
        executionTime: data.execution_time || "00:00",
        timezone: data.timezone || "Asia/Manila",
      });
      setSuccess("Retirement settings saved.");
      showSuccess("Retirement settings saved.");
    } catch (err) {
      setSaveFailed(true);
      setError(err.message || "Could not save retirement settings.");
      showError(err.message || "Could not save retirement settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="settings-content-card">
        <p className="settings-content-description">Loading retirement settings…</p>
      </div>
    );
  }

  return (
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">Retirement Auto-Archiving</h2>
        <p className="settings-content-description">
          Configure when personnel who reach mandatory retirement age are automatically archived.
        </p>
      </div>

      {error && (
        <div className="settings-coming-soon" role="alert">
          <span className="settings-coming-soon-pill">Error</span>
          <p className="settings-coming-soon-note">{error}</p>
        </div>
      )}

      {success && (
        <div className="settings-coming-soon">
          <span className="settings-coming-soon-pill" style={{ background: "#dcfce7", color: "#166534" }}>
            Saved
          </span>
          <p className="settings-coming-soon-note">{success}</p>
        </div>
      )}

      <div className="settings-retirement-grid">
        {/* Automatic Archiving */}
        <section className="settings-retirement-section">
          <h3 className="settings-retirement-section-title">Automatic Archiving</h3>
          <p className="settings-retirement-section-desc">
            Automatically archive personnel after reaching mandatory retirement eligibility and completing the configured grace period.
          </p>
          <div className="settings-preview-row">
            <div>
              <div className="settings-preview-label">Enable Automatic Archiving</div>
              <div className="settings-preview-hint">
                When disabled, no personnel will be auto-archived by the retirement job.
              </div>
            </div>
            <button
              type="button"
              className={`settings-toggle ${enabled ? "settings-toggle-on" : "settings-toggle-off"}`}
              aria-pressed={enabled}
              onClick={() => {
                setSaveFailed(false);
                setEnabled((v) => !v);
              }}
            >
              <span className="settings-toggle-track">
                <span className="settings-toggle-thumb" />
              </span>
            </button>
          </div>
        </section>

        {/* Grace Period */}
        <section className="settings-retirement-section">
          <h3 className="settings-retirement-section-title">Grace Period</h3>
          <p className="settings-retirement-section-desc">
            Number of days to wait after the mandatory retirement date before automatically archiving personnel.
          </p>
          <div className="settings-preview-field">
            <label className="settings-preview-label">Grace Period</label>
            <div className="settings-preview-input-group">
              <input
                type="number"
                min={0}
                max={365}
                value={grace}
                onChange={(e) => {
                  setSaveFailed(false);
                  setGrace(Number(e.target.value));
                }}
                className="settings-preview-input"
              />
              <span className="settings-preview-unit">Days</span>
            </div>
            <p className="settings-preview-hint">
              Archiving waits this many days after the retirement date. For example, with 3 days set, someone retiring on November 6 will be archived on November 9.
            </p>
          </div>
        </section>

        {/* Execution Schedule */}
        <section className="settings-retirement-section">
          <h3 className="settings-retirement-section-title">Execution Schedule</h3>
          <p className="settings-retirement-section-desc">
            Planned schedule for the automatic retirement archiving process.
          </p>
          <div className="settings-preview-field">
            <label className="settings-preview-label">Execution Time</label>
            <input
              type="time"
              value={executionTime}
              onChange={(e) => {
                setSaveFailed(false);
                setExecutionTime(e.target.value);
              }}
              className="settings-preview-input"
            />
          </div>
          <div className="settings-preview-field">
            <label className="settings-preview-label">Time Zone</label>
            <select
              value={timezone}
              onChange={(e) => {
                setSaveFailed(false);
                setTimezone(e.target.value);
              }}
              className="settings-preview-input"
            >
              <option value="Asia/Manila">Asia/Manila (Philippine Time)</option>
            </select>
          </div>
          <p className="settings-preview-hint">
            Archiving is checked every hour. It only runs at or after the time you set.
            {" "}For example, with {formatTime(executionTime)} chosen, nothing happens earlier; archiving starts at {formatTime(executionTime)}.
          </p>
        </section>
      </div>

      <div className="settings-retirement-save-row">
        <div>
          <div className="settings-preview-label">Settings</div>
          <div className="settings-preview-hint">
            Your changes will apply after saving.
          </div>
        </div>
        <SaveButton
          onClick={handleSave}
          disabled={saving || !isDirty}
          dirty={isDirty}
          busy={saving}
          failed={saveFailed}
          hintId="save-retirement-hint"
          showStatus
        >
          Save Changes
        </SaveButton>
      </div>

      {updatedAt && (
        <p className="settings-preview-hint" style={{ marginTop: 12 }}>
          Last updated: {new Date(updatedAt).toLocaleString()} {updatedBy ? `by ${updatedBy}` : ""}
        </p>
      )}
    </div>
  );
}
