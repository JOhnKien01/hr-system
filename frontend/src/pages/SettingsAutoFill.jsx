import { useEffect, useState } from "react";
import { Award, CalendarDays, PenLine, Wand2 } from "lucide-react";
import { getExportSettings, updateExportSettings } from "../api/exportSettingsApi";
import { setExportDefaults } from "../utils/exportDefaults";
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
    key: "leaveRecordSignatoryName",
    label: "Certified Correct By",
    fallback: "AIRA TERRESSA V. BATAC",
  },
  {
    key: "leaveRecordSignatoryPosition",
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

  const header = (
    <SettingsPageHeader
      icon={<Wand2 size={18} />}
             title="Settings / Export Auto Fill"
    />
  );

  if (loading) {
    return (
      <div className="settings-content-card">
        {header}
        <div className="settings-loading" role="status">
          Loading auto-fill settings…
        </div>
      </div>
    );
  }

  if (isPermissionError(error) && saved === null) {
    return (
      <div className="settings-content-card">
        {header}
        <AccessDenied pageName="Export Auto Fill" className="access-denied--settings" />
      </div>
    );
  }

  const renderField = (field) => (
    <SettingsField id={`autofill-${field.key}`} label={field.label} key={field.key}>
      <input
        id={`autofill-${field.key}`}
        type="text"
        className="settings-input"
        maxLength={255}
        autoComplete="off"
        value={values[field.key]}
        placeholder={field.fallback}
        onChange={(event) => handleChange(field.key, event.target.value)}
      />
    </SettingsField>
  );

  return (
    <div className="settings-content-card">
      {header}

      {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
      {success && <SettingsNotice tone="success">{success}</SettingsNotice>}
      {!isComplete && (
        <SettingsNotice tone="warning">
          All six values are required before the defaults can be saved.
        </SettingsNotice>
      )}

      <SettingsSection
        icon={<PenLine size={16} />}
        title="Service Record"
        description="Used by the “Certified Correct By” block at the foot of the Service Record export."
      >
        <div className="settings-field-grid">
          {FIELDS.slice(0, 2).map(renderField)}
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<CalendarDays size={16} />}
        title="Leave Record"
        description="Used by the “Certified Correct By” block at the foot of the Leave Record export."
      >
        <div className="settings-field-grid">
          {FIELDS.slice(2, 4).map(renderField)}
        </div>
      </SettingsSection>

      <SettingsSection
        icon={<Award size={16} />}
        title="Certificates"
        description="Used by the signatory block of the Certificate of Employment and Contract of Service certificates."
      >
        <div className="settings-field-grid">
          {FIELDS.slice(4).map(renderField)}
        </div>
      </SettingsSection>

      <SettingsSaveBar
        title={isDirty ? "Unsaved changes" : "All changes saved"}
        dirty={isDirty}
        hint={
          updatedAt
            ? `Last updated ${new Date(updatedAt).toLocaleString()}${updatedBy ? ` by ${updatedBy}` : ""}`
            : "Your changes apply to the next export you open."
        }
      >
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
      </SettingsSaveBar>
    </div>
  );
}
