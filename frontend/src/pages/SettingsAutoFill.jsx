import { useEffect, useState } from "react";
import { getExportSettings, updateExportSettings } from "../api/exportSettingsApi";
import { setExportDefaults } from "../utils/exportDefaults";
import { showSuccess, showError } from "../utils/toast";
import SaveButton from "../components/ui/SaveButton";

import "../styles/pages/Settings.css";

const FIELDS = [
  {
    key: "serviceRecordSignatoryName",
    label: "Certified Correct By",
    fallback: "AIRA TERRESSA V. BATAC",
  },
  {
    key: "serviceRecordSignatoryPosition",
    label: "Signatory Position",
    fallback: "OIC Chief, Human Resource Management Section",
  },
  {
    key: "certificateSignatoryName",
    label: "Chief / Authorized Signatory Name",
    fallback: "CECILIO D. GALLARDO",
  },
  {
    key: "certificateSignatoryPosition",
    label: "Signatory Position / Title",
    fallback: "Chief, Human Resources Management Section",
  },
];

const BLANK = Object.fromEntries(FIELDS.map((field) => [field.key, ""]));

export default function SettingsAutoFill() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [values, setValues] = useState(BLANK);
  const [saved, setSaved] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [updatedBy, setUpdatedBy] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getExportSettings();
        if (cancelled) return;
        const next = Object.fromEntries(
          FIELDS.map((field) => [field.key, data[field.key] || field.fallback]),
        );
        setValues(next);
        setSaved(next);
        setExportDefaults(next);
        setUpdatedAt(data.updated_at || null);
        setUpdatedBy(data.updated_by || null);
        setError("");
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load export auto-fill settings.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty =
    saved !== null && FIELDS.some((field) => values[field.key] !== saved[field.key]);
  const isComplete = FIELDS.every((field) => values[field.key].trim());

  const handleChange = (key, value) => {
    setSaveFailed(false);
    setSuccess("");
    setValues((previous) => ({ ...previous, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveFailed(false);
    setError("");
    setSuccess("");
    try {
      const payload = Object.fromEntries(
        FIELDS.map((field) => [field.key, values[field.key].trim()]),
      );
      const data = await updateExportSettings(payload);
      const next = Object.fromEntries(
        FIELDS.map((field) => [field.key, data[field.key] || field.fallback]),
      );
      setValues(next);
      setSaved(next);
      setExportDefaults(next);
      setUpdatedAt(data.updated_at || null);
      setUpdatedBy(data.updated_by || null);
      setSuccess("Auto-fill defaults saved.");
      showSuccess("Auto-fill defaults saved.");
    } catch (err) {
      setSaveFailed(true);
      setError(err.message || "Could not save export auto-fill settings.");
      showError(err.message || "Could not save export auto-fill settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="settings-content-card">
        <p className="settings-content-description">Loading auto-fill settings…</p>
      </div>
    );
  }

  const renderField = (field) => (
    <div className="settings-preview-field" key={field.key}>
      <label className="settings-preview-label" htmlFor={`autofill-${field.key}`}>
        {field.label}
      </label>
      <input
        id={`autofill-${field.key}`}
        type="text"
        className="settings-preview-input"
        maxLength={255}
        value={values[field.key]}
        placeholder={field.fallback}
        onChange={(event) => handleChange(field.key, event.target.value)}
      />
    </div>
  );

  return (
    <div className="settings-content-card">
      <div className="settings-content-header">
        <h2 className="settings-content-title">Export Auto Fill</h2>
      </div>

      <p className="settings-content-description">
        These values prefill the signatory fields when you export a Service Record, Leave
        Record, Certificate of Employment or Contract of Service certificate. They are only
        starting values — every field stays editable in the export window.
      </p>

      {error && (
        <div className="settings-coming-soon" role="alert">
          <span className="settings-coming-soon-pill">Error</span>
          <p className="settings-coming-soon-note">{error}</p>
        </div>
      )}

      {success && (
        <div className="settings-coming-soon">
          <span
            className="settings-coming-soon-pill"
            style={{ background: "#dcfce7", color: "#166534" }}
          >
            Saved
          </span>
          <p className="settings-coming-soon-note">{success}</p>
        </div>
      )}

      <div className="settings-retirement-grid">
        <section className="settings-retirement-section">
          <h3 className="settings-retirement-section-title">Service Record &amp; Leave Record</h3>
          <p className="settings-retirement-section-desc">
            Used by the &ldquo;Certified Correct By&rdquo; block at the foot of the Service
            Record and Leave Record exports.
          </p>
          {FIELDS.slice(0, 2).map(renderField)}
        </section>

        <section className="settings-retirement-section">
          <h3 className="settings-retirement-section-title">Certificates</h3>
          <p className="settings-retirement-section-desc">
            Used by the signatory block of the Certificate of Employment and Contract of
            Service certificates.
          </p>
          {FIELDS.slice(2).map(renderField)}
        </section>
      </div>

      <div className="settings-retirement-save-row">
        <div>
          <div className="settings-preview-label">Settings</div>
          <div className="settings-preview-hint">
            {isComplete
              ? "Your changes will apply to the next export you open."
              : "All four values are required."}
          </div>
        </div>
        <SaveButton
          onClick={handleSave}
          disabled={saving || !isDirty || !isComplete}
          dirty={isDirty}
          busy={saving}
          failed={saveFailed}
          hintId="save-autofill-hint"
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
