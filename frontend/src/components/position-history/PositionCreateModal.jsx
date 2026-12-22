import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, ShieldCheck, X } from "lucide-react";

import { ComboField } from "../ui/FormFields";
import LoadStateMessage from "../ui/LoadStateMessage";
import SecurityPasscodeConfirmDialog from "../auth/SecurityPasscodeConfirmDialog";
import { createPosition, getPositionCreateOptions } from "../../api/positionHistoryApi";
import {
  buildPositionEditPayload,
  validateNewPositionTitle,
  validatePositionEdit,
} from "../../utils/positionEdit";
import { showSuccess } from "../../utils/toast";
import usePhilippineToday from "../../hooks/usePhilippineToday";

import "../../styles/components/ConfirmDialog.css";
import "../../styles/pages/PositionHistoryDetail.css";
import "../../styles/components/PositionEditDrawer.css";

// Same lookup keys the editor uses; the server returns them from
// GET /positions/options. Creation writes ONLY these existing
// plantilla_information columns — no employee, service record or history row.
const DROPDOWNS = [
  { key: "ppaAttributionId", label: "P/P/A Attribution", options: "ppaAttributions" },
  { key: "operatingUnitId", label: "Operating Unit", options: "operatingUnits" },
  { key: "areaId", label: "Area Code", options: "areaCodes" },
  { key: "areaTypeId", label: "Area Type", options: "areaTypes" },
  { key: "placeAssignmentId", label: "Place of Assignment", options: "placeAssignments" },
  { key: "positionLevelId", label: "Position Level", options: "positionLevels" },
  { key: "organizationalUnitId", label: "Organizational Unit", options: "organizationalUnits" },
];

const EMPTY_VALUES = {
  itemNumber: "",
  plantillaYear: "",
  positionId: "",
  newPositionTitle: "",
  newPositionCode: "",
  salaryGrade: "",
  ppaAttributionId: "",
  operatingUnitId: "",
  areaId: "",
  areaTypeId: "",
  placeAssignmentId: "",
  positionLevelId: "",
  organizationalUnitId: "",
};

function CreateInput({ label, name, value, error, onChange, type = "text", min, max, step }) {
  return (
    <label className="phd-field" htmlFor={`position-create-${name}`}>
      <span>{label}</span>
      <input
        id={`position-create-${name}`}
        className={`phd-input${error ? " is-invalid" : ""}`}
        type={type}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
        // type="number" still accepts "-", "+", "e" and "."; reject them so a
        // salary grade cannot go negative while typing, not only on submit.
        onKeyDown={
          type === "number"
            ? (event) => {
                if (["-", "+", "e", "E", ".", ","].includes(event.key)) event.preventDefault();
              }
            : undefined
        }
      />
      {error && <span className="phd-field-error">{error}</span>}
    </label>
  );
}

export default function PositionCreateModal({ onClose, onCreated }) {
  const today = usePhilippineToday();
  const [options, setOptions] = useState(null);
  // New plantilla items almost always belong to the current plantilla year, so
  // prefill the Philippine year and let the user change it.
  const [values, setValues] = useState(() => ({
    ...EMPTY_VALUES,
    plantillaYear: String(today).slice(0, 4),
  }));
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // "existing" picks a title from the positions catalog; "new" creates a new
  // positions row (title + code) together with the plantilla item.
  const [titleMode, setTitleMode] = useState("existing");

  useEffect(() => {
    function handleKeyDown(event) {
      // While the passcode dialog is open it owns Escape; closing the form
      // behind it would drop everything the user typed.
      if (event.key === "Escape" && !confirmOpen) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, confirmOpen]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await getPositionCreateOptions();
        if (!cancelled) setOptions(result.options || {});
      } catch (err) {
        if (!cancelled) setLoadError(err.message || "Could not load the position form.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const setField = (key, value) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = () => {
    if (saving || loading || loadError) return;
    const nextErrors = validatePositionEdit(values);
    if (titleMode === "new") {
      delete nextErrors.positionId;
      Object.assign(nextErrors, validateNewPositionTitle(values));
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    // Nothing is written until the application lock is confirmed. The server
    // re-verifies the passcode, so this dialog is convenience, not proof.
    setConfirmOpen(true);
  };

  const handleConfirmed = async (passcode) => {
    setSaving(true);
    try {
      await createPosition(buildPositionEditPayload(values), passcode);
      showSuccess("Position added successfully.", { key: "position-create" });
      setConfirmOpen(false);
      onCreated?.();
      onClose();
    } catch (err) {
      // Server field errors belong on the form; the dialog shows the message.
      if (err.fields) setErrors(err.fields);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const selectedTitle =
    titleMode === "new"
      ? values.newPositionTitle.trim()
      : options?.positions?.find(
          (option) => String(option.value) === String(values.positionId),
        )?.label;
  const positionSummary =
    [values.itemNumber, selectedTitle].filter(Boolean).join(" — ") || "New plantilla item";

  return createPortal(
    <div
      className="phd-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="phd-modal pm-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="position-create-title"
      >
        <header className="phd-modal-head">
          <div className="phd-modal-heading">
            <h2 id="position-create-title">Add New Position</h2>
            <p className="phd-modal-sub">
              Creates a new plantilla item. Employee assignment and service records stay
              separate, so the item starts Vacant.
            </p>
          </div>
          <button
            type="button"
            className="phd-modal-close"
            aria-label="Close add position form"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="phd-modal-body">
          {loading ? (
            <LoadStateMessage variant="loading" title="Loading form options..." />
          ) : loadError ? (
            <LoadStateMessage variant="error" title="Couldn't load the form" detail={loadError} />
          ) : (
            <div className="phd-form-grid">
              <CreateInput
                label="Plantilla Item Number"
                name="itemNumber"
                value={values.itemNumber}
                error={errors.itemNumber}
                onChange={setField}
              />
              <CreateInput
                label="Plantilla Year"
                name="plantillaYear"
                value={values.plantillaYear}
                error={errors.plantillaYear}
                onChange={setField}
              />
              <CreateInput
                label="Salary Grade"
                name="salaryGrade"
                type="number"
                min="1"
                max="127"
                step="1"
                value={values.salaryGrade}
                error={errors.salaryGrade}
                onChange={setField}
              />

              {titleMode === "existing" ? (
                <>
                  <div className="phd-field">
                    <ComboField
                      name="positionId"
                      label="Position Title"
                      value={values.positionId}
                      options={options?.positions || []}
                      onSelect={setField}
                      error={errors.positionId}
                    />
                    {errors.positionId && (
                      <span className="phd-field-error">{errors.positionId}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="confirm-cancel-btn phd-title-toggle"
                    onClick={() => {
                      setTitleMode("new");
                      setField("positionId", "");
                      setErrors({});
                    }}
                  >
                    <Plus size={14} aria-hidden="true" /> New position title
                  </button>
                </>
              ) : (
                <>
                  <CreateInput
                    label="New Position Title"
                    name="newPositionTitle"
                    value={values.newPositionTitle}
                    error={errors.newPositionTitle}
                    onChange={setField}
                  />
                  <CreateInput
                    label="Position Code"
                    name="newPositionCode"
                    value={values.newPositionCode}
                    error={errors.newPositionCode}
                    onChange={setField}
                  />
                  <button
                    type="button"
                    className="confirm-cancel-btn phd-title-toggle"
                    onClick={() => {
                      setTitleMode("existing");
                      setField("newPositionTitle", "");
                      setField("newPositionCode", "");
                      setErrors({});
                    }}
                  >
                    Pick an existing title
                  </button>
                </>
              )}

              {DROPDOWNS.map(({ key, label, options: optionKey }) => (
                <div className="phd-field" key={key}>
                  <ComboField
                    name={key}
                    label={label}
                    value={values[key]}
                    options={options?.[optionKey] || []}
                    onSelect={setField}
                    error={errors[key]}
                  />
                  {errors[key] && <span className="phd-field-error">{errors[key]}</span>}
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="phd-modal-foot">
          <button type="button" className="confirm-cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="confirm-primary-btn"
            disabled={loading || Boolean(loadError) || saving}
            onClick={handleSubmit}
          >
            {saving ? "Adding..." : "Add Position"}
          </button>
        </footer>
      </aside>

      <SecurityPasscodeConfirmDialog
        open={confirmOpen}
        count={1}
        hideCount
        hideWarning
        danger={false}
        icon={ShieldCheck}
        title="Confirm new position"
        bodyText="Enter your application lock passcode to create this plantilla item."
        names={[positionSummary]}
        namesLabel="Position"
        confirmLabel="Add Position"
        busyLabel="Adding…"
        busy={saving}
        onConfirm={handleConfirmed}
        onCancel={() => {
          if (!saving) setConfirmOpen(false);
        }}
      />
    </div>,
    document.body,
  );
}
