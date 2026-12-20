import { useEffect, useState } from "react";
import { CalendarClock, CalendarDays, Clock3 } from "lucide-react";
import {
  getRetirementSettings,
  updateRetirementSettings,
} from "../api/retirementSettingsApi";
import { showSuccess, showError } from "../utils/toast";
import { isPermissionError } from "../utils/permissionError";
import SaveButton from "../components/ui/SaveButton";
import AccessDenied from "../components/ui/AccessDenied";
import {
  SettingsField,
  SettingsNotice,
  SettingsPageHeader,
  SettingsSaveBar,
  SettingsSection,
} from "../components/settings/SettingsBlocks";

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

  const header = (
    <SettingsPageHeader
      icon={<CalendarClock size={18} />}
               title="Settings / Retirement & Archiving"
      actions={
        <span className={`settings-pill ${enabled ? "settings-pill--success" : "settings-pill--neutral"}`}>
          {enabled ? "Automatic archiving on" : "Automatic archiving off"}
        </span>
      }
    />
  );

  if (loading) {
    return (
      <div className="settings-content-card">
        {header}
        <div className="settings-loading" role="status">
          Loading retirement settings…
        </div>
      </div>
    );
  }

  if (isPermissionError(error) && saved === null) {
    return (
      <div className="settings-content-card">
        {header}
        <AccessDenied pageName="Retirement & Archiving" className="access-denied--settings" />
      </div>
    );
  }

  return (
    <div className="settings-content-card">
      {header}

      {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
      {success && <SettingsNotice tone="success">{success}</SettingsNotice>}

      <SettingsSection
        icon={<CalendarDays size={16} />}
        title="Automatic Archiving"
        description="When this is off, the retirement job never archives anyone. Every record stays where it is."
        flush
      >
        <div className="settings-row-list">
          <div className="settings-control-row">
            <div className="settings-control-body">
              <span className="settings-control-title">Enable automatic archiving</span>
              <p className="settings-control-hint">
                Personnel are archived after the mandatory retirement date plus the grace period.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Enable automatic retirement archiving"
              className={`settings-switch ${enabled ? "is-on" : ""}`}
              onClick={() => {
                setSaveFailed(false);
                setEnabled((value) => !value);
              }}
            >
              <span className="settings-switch-track" aria-hidden="true">
                <span className="settings-switch-thumb" />
              </span>
            </button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<Clock3 size={16} />}
        title="Archive Rules"
        description="These values decide the day and the hour the archive job runs."
      >
        <div className="settings-field-grid">
          <SettingsField
            id="retirement-grace"
            label="Grace period"
            hint="Days to wait after the retirement date. With 3 days, a November 6 retirement is archived on November 9."
          >
            <div className="settings-input-group">
              <input
                id="retirement-grace"
                type="number"
                min={0}
                max={365}
                className="settings-input"
                value={grace}
                onChange={(event) => {
                  setSaveFailed(false);
                  setGrace(Number(event.target.value));
                }}
              />
              <span className="settings-input-unit">Days</span>
            </div>
          </SettingsField>

          <SettingsField
            id="retirement-time"
            label="Execution time"
            hint={`Archiving is checked every hour and only runs at or after ${formatTime(executionTime)} Philippine Time.`}
          >
            <input
              id="retirement-time"
              type="time"
              className="settings-input"
              value={executionTime}
              onChange={(event) => {
                setSaveFailed(false);
                setExecutionTime(event.target.value);
              }}
            />
          </SettingsField>

          <SettingsField id="retirement-timezone" label="Time zone">
            <select
              id="retirement-timezone"
              className="settings-input"
              value={timezone}
              onChange={(event) => {
                setSaveFailed(false);
                setTimezone(event.target.value);
              }}
            >
              <option value="Asia/Manila">Asia/Manila (Philippine Time)</option>
            </select>
          </SettingsField>
        </div>
      </SettingsSection>

      <SettingsSaveBar
        title={isDirty ? "Unsaved changes" : "All changes saved"}
        dirty={isDirty}
        hint={
          updatedAt
            ? `Last updated ${new Date(updatedAt).toLocaleString()}${updatedBy ? ` by ${updatedBy}` : ""}`
            : "Your changes apply after saving."
        }
      >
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
      </SettingsSaveBar>
    </div>
  );
}
