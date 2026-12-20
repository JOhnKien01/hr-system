import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { getLeaveEntitlements, updateLeaveEntitlement } from "../api/leaveApi";
import { showError, showSuccess } from "../utils/toast";
import { isPermissionError } from "../utils/permissionError";
import SaveButton from "../components/ui/SaveButton";
import AccessDenied from "../components/ui/AccessDenied";
import {
  SettingsNotice,
  SettingsPageHeader,
  SettingsSaveBar,
  SettingsSection,
} from "../components/settings/SettingsBlocks";

import "../styles/pages/Settings.css";

const normalize = (data) =>
  (data?.entitlements || []).map((row) => ({
    code: row.code,
    label: row.label,
    total: Number(row.total ?? 0),
  }));

export default function SettingsLeaveEntitlements() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [rows, setRows] = useState([]);
  const [saved, setSaved] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getLeaveEntitlements();
        if (cancelled) return;
        const next = normalize(data);
        setRows(next);
        setSaved(next);
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load leave entitlements.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty = rows.some(
    (row, index) => Number(row.total) !== Number(saved[index]?.total)
  );

  const updateRow = (code, value) => {
    setSaveFailed(false);
    setRows((current) =>
      current.map((row) => (row.code === code ? { ...row, total: value } : row))
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveFailed(false);
    setError("");
    try {
      for (const row of rows) {
        const original = saved.find((item) => item.code === row.code);
        if (original && Number(original.total) === Number(row.total)) continue;
        await updateLeaveEntitlement(row.code, Number(row.total));
      }
      const next = normalize(await getLeaveEntitlements());
      setRows(next);
      setSaved(next);
      showSuccess("Leave entitlements saved.");
    } catch (err) {
      setSaveFailed(true);
      setError(err.message || "Could not save the leave entitlements.");
      showError(err.message || "Could not save the leave entitlements.");
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <SettingsPageHeader
      icon={<CalendarDays size={18} />}
             title="Settings / Leave Entitlements"
    />
  );

  if (loading) {
    return (
      <div className="settings-content-card">
        {header}
        <div className="settings-loading" role="status">
          Loading leave entitlements…
        </div>
      </div>
    );
  }

  if (isPermissionError(error) && saved.length === 0) {
    return (
      <div className="settings-content-card">
        {header}
        <AccessDenied pageName="Leave Entitlements" className="access-denied--settings" />
      </div>
    );
  }

  return (
    <div className="settings-content-card">
      {header}

      {error && <SettingsNotice tone="error">{error}</SettingsNotice>}

      <SettingsSection
        icon={<CalendarDays size={16} />}
        title="Annual Entitlement per Category"
        description="Days per year. Set 0 when the category is not used."
        flush
      >
        {rows.length === 0 ? (
          <div className="settings-empty">
            <span className="settings-empty-title">No leave categories are configured.</span>
            <p className="settings-empty-text">Run the leave entitlements migration, then reload this page.</p>
          </div>
        ) : (
          <div className="settings-row-list">
            {rows.map((row) => (
              <div className="settings-control-row" key={row.code}>
                <div className="settings-control-body">
                  <label className="settings-control-title" htmlFor={`entitlement-${row.code}`}>
                    {row.label}
                  </label>
                  <p className="settings-control-hint">Code: {row.code}</p>
                </div>
                <div className="settings-input-group">
                  <input
                    id={`entitlement-${row.code}`}
                    type="number"
                    min={0}
                    step="0.001"
                    inputMode="decimal"
                    className="settings-input"
                    value={row.total}
                    onChange={(event) => updateRow(row.code, event.target.value)}
                  />
                  <span className="settings-input-unit">Days</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </SettingsSection>

      <SettingsSaveBar
        title={isDirty ? "Unsaved changes" : "All changes saved"}
        dirty={isDirty}
        hint="Your changes apply after saving."
      >
        <SaveButton
          onClick={handleSave}
          disabled={saving || !isDirty || rows.length === 0}
          dirty={isDirty}
          busy={saving}
          failed={saveFailed}
          hintId="save-leave-entitlements-hint"
          showStatus
        >
          Save Changes
        </SaveButton>
      </SettingsSaveBar>
    </div>
  );
}
