import { useEffect, useState } from "react";
import { getLeaveEntitlements, updateLeaveEntitlement } from "../api/leaveApi";
import { showError, showSuccess } from "../utils/toast";
import SaveButton from "../components/SaveButton";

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

  if (loading) {
    return (
      <div className="settings-content-card">
        <p className="settings-content-description">Loading leave entitlements…</p>
      </div>
    );
  }

  return (
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">Leave Entitlements</h2>
        <p className="settings-content-description">
          Annual day allowances for the leave categories that have no ledger account of their
          own. They feed the Annual Leave Overview on each employee's Leave Ledger and never
          change the VL/SL balances.
        </p>
      </div>

      {error && (
        <div className="settings-coming-soon" role="alert">
          <span className="settings-coming-soon-pill">Error</span>
          <p className="settings-coming-soon-note">{error}</p>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="settings-preview-hint">
          No leave categories are configured. Run the leave entitlements migration.
        </p>
      ) : (
        <div className="settings-retirement-grid">
          {rows.map((row) => (
            <section className="settings-retirement-section" key={row.code}>
              <h3 className="settings-retirement-section-title">{row.label}</h3>
              <p className="settings-retirement-section-desc">
                Days per year for {row.label}. Set 0 when the category is not used.
              </p>
              <div className="settings-preview-field">
                <label
                  className="settings-preview-label"
                  htmlFor={`entitlement-${row.code}`}
                >
                  Annual entitlement
                </label>
                <div className="settings-preview-input-group">
                  <input
                    id={`entitlement-${row.code}`}
                    type="number"
                    min={0}
                    step="0.001"
                    className="settings-preview-input"
                    value={row.total}
                    onChange={(event) => updateRow(row.code, event.target.value)}
                  />
                  <span className="settings-preview-unit">Days</span>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="settings-retirement-save-row">
        <div>
          <div className="settings-preview-label">Settings</div>
          <div className="settings-preview-hint">Your changes will apply after saving.</div>
        </div>
        <SaveButton
          onClick={handleSave}
          disabled={saving || !isDirty}
          dirty={isDirty}
          busy={saving}
          failed={saveFailed}
          hintId="save-leave-entitlements-hint"
          showStatus
        >
          Save Changes
        </SaveButton>
      </div>
    </div>
  );
}
