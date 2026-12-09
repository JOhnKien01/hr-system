import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
<<<<<<< HEAD
import { X } from "lucide-react";

import { ComboField } from "../ui/FormFields";
import LoadStateMessage from "../ui/LoadStateMessage";
=======
import { ShieldCheck, X } from "lucide-react";

import { ComboField } from "../ui/FormFields";
import LoadStateMessage from "../ui/LoadStateMessage";
import SecurityPasscodeConfirmDialog from "../auth/SecurityPasscodeConfirmDialog";
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
import { getPositionForEdit, updatePosition } from "../../api/positionHistoryApi";
import {
  buildPositionEditPayload,
  validatePositionEdit,
} from "../../utils/positionEdit";
<<<<<<< HEAD
import { showError, showSuccess } from "../../utils/toast";
=======
import { showSuccess } from "../../utils/toast";
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

import "../../styles/components/ConfirmDialog.css";
import "../../styles/pages/PositionHistoryDetail.css";
import "../../styles/components/PositionEditDrawer.css";

const DROPDOWNS = [
  { key: "positionId", label: "Position Title", options: "positions" },
  { key: "ppaAttributionId", label: "P/P/A Attribution", options: "ppaAttributions" },
  { key: "operatingUnitId", label: "Operating Unit", options: "operatingUnits" },
  { key: "areaId", label: "Area Code", options: "areaCodes" },
  { key: "areaTypeId", label: "Area Type", options: "areaTypes" },
  { key: "placeAssignmentId", label: "Place of Assignment", options: "placeAssignments" },
  { key: "positionLevelId", label: "Position Level", options: "positionLevels" },
  { key: "organizationalUnitId", label: "Organizational Unit", options: "organizationalUnits" },
];

function toValues(position) {
  return {
    itemNumber: position.itemNumber || "",
    plantillaYear: position.plantillaYear || "",
    positionId: position.positionId || "",
    salaryGrade: position.salaryGrade || "",
    ppaAttributionId: position.ppaAttributionId || "",
    operatingUnitId: position.operatingUnitId || "",
    areaId: position.areaId || "",
    areaTypeId: position.areaTypeId || "",
    placeAssignmentId: position.placeAssignmentId || "",
    positionLevelId: position.positionLevelId || "",
    organizationalUnitId: position.organizationalUnitId || "",
  };
}

<<<<<<< HEAD
function EditInput({ label, name, value, error, onChange, type = "text" }) {
=======
function EditInput({ label, name, value, error, onChange, type = "text", min, max, step }) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  return (
    <label className="phd-field" htmlFor={`position-edit-${name}`}>
      <span>{label}</span>
      <input
        id={`position-edit-${name}`}
        className={`phd-input${error ? " is-invalid" : ""}`}
        type={type}
<<<<<<< HEAD
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
=======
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
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
      />
      {error && <span className="phd-field-error">{error}</span>}
    </label>
  );
}

export default function PositionEditDrawer({ position, onClose, onSaved }) {
  const plantillaId = position?.plantillaId;
  const [data, setData] = useState(null);
  const [values, setValues] = useState(null);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
<<<<<<< HEAD

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);
=======
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(event) {
      // While the passcode dialog is open it owns Escape.
      if (event.key === "Escape" && !confirmOpen) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, confirmOpen]);
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await getPositionForEdit(plantillaId);
        if (!cancelled) {
          setData(result);
          setValues(toValues(result.position));
        }
      } catch (err) {
        if (!cancelled) setLoadError(err.message || "Could not load this position for editing.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (plantillaId !== undefined && plantillaId !== null) load();
    return () => {
      cancelled = true;
    };
  }, [plantillaId]);

  const setField = (key, value) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

<<<<<<< HEAD
  const handleSubmit = async () => {
=======
  const handleSubmit = () => {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    if (!values || saving) return;
    const nextErrors = validatePositionEdit(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

<<<<<<< HEAD
    setSaving(true);
    try {
      await updatePosition(plantillaId, buildPositionEditPayload(values));
      showSuccess("Position updated successfully.", { key: "position-edit" });
=======
    // PUT /positions/:plantillaId requires the application lock passcode; the
    // server re-verifies it before the UPDATE, so it must be asked for here.
    setConfirmOpen(true);
  };

  const handleConfirmed = async (passcode) => {
    setSaving(true);
    try {
      await updatePosition(plantillaId, buildPositionEditPayload(values), passcode);
      showSuccess("Position updated successfully.", { key: "position-edit" });
      setConfirmOpen(false);
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
      onSaved?.();
      onClose();
    } catch (err) {
      if (err.fields) setErrors(err.fields);
<<<<<<< HEAD
      showError(
        err.message || "Could not save this position. Please try again.",
        { key: "position-edit" },
      );
=======
      throw err;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } finally {
      setSaving(false);
    }
  };

<<<<<<< HEAD
=======
  const positionSummary =
    [data?.position?.plantillaNumber, data?.position?.positionTitle]
      .filter(Boolean)
      .join(" — ") || "This plantilla item";

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  return createPortal(
    <div
      className="phd-modal-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="phd-modal pm-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="position-edit-title"
      >
        <header className="phd-modal-head">
          <div className="phd-modal-heading">
            <h2 id="position-edit-title">Plantilla Position Details</h2>
            <p className="phd-modal-sub">
              Official plantilla fields for this item. Changes are saved directly to the
              existing record.
            </p>
          </div>
          <button
            type="button"
            className="phd-modal-close"
            aria-label="Close position editor"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="phd-modal-body">
          {loading ? (
            <LoadStateMessage variant="loading" title="Loading position details..." />
          ) : loadError ? (
            <LoadStateMessage variant="error" title="Couldn't load position" detail={loadError} />
          ) : (
            <>
              <div className="phd-form-grid">
                <EditInput
                  label="Plantilla Item Number"
                  name="itemNumber"
                  value={values?.itemNumber ?? ""}
                  error={errors.itemNumber}
                  onChange={setField}
                />
                <EditInput
                  label="Plantilla Year"
                  name="plantillaYear"
                  value={values?.plantillaYear ?? ""}
                  error={errors.plantillaYear}
                  onChange={setField}
                />
                <EditInput
                  label="Salary Grade"
                  name="salaryGrade"
                  type="number"
<<<<<<< HEAD
=======
                  min="1"
                  max="127"
                  step="1"
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
                  value={values?.salaryGrade ?? ""}
                  error={errors.salaryGrade}
                  onChange={setField}
                />

                {DROPDOWNS.map(({ key, label, options }) => (
                  <div className="phd-field" key={key}>
                    <ComboField
                      name={key}
                      label={label}
                      value={values?.[key] ?? ""}
                      options={data?.options?.[options] || []}
                      onSelect={setField}
                      error={errors[key]}
<<<<<<< HEAD
                      showChevron
=======
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
                    />
                    {errors[key] && <span className="phd-field-error">{errors[key]}</span>}
                  </div>
                ))}
              </div>
            </>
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
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </footer>
      </aside>
<<<<<<< HEAD
=======

      <SecurityPasscodeConfirmDialog
        open={confirmOpen}
        count={1}
        hideCount
        hideWarning
        danger={false}
        icon={ShieldCheck}
        title="Confirm changes"
        bodyText="Enter your application lock passcode to save these plantilla details."
        names={[positionSummary]}
        namesLabel="Position"
        confirmLabel="Save changes"
        busyLabel="Saving…"
        busy={saving}
        onConfirm={handleConfirmed}
        onCancel={() => {
          if (!saving) setConfirmOpen(false);
        }}
      />
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    </div>,
    document.body,
  );
}
