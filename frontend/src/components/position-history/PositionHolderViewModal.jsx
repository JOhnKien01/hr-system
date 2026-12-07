import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import Button from "../ui/Button";
import DatePicker from "../ui/DatePicker";
import { formatServiceDate, isManualHolder, manualHolderDisplayName, validateHolderForm } from "../../utils/positionHistory";

import "../../styles/components/ConfirmDialog.css";
import "../../styles/components/PositionDetailsDrawer.css";

// Read-only detail view for one position holder, shown as a side drawer.
// Manual holders can also be edited in place here, without a separate modal.
export default function PositionHolderViewModal({ holder, position, onClose, onSave }) {
  const current = holder.type === "current";
  const editable = isManualHolder(holder);

  const [isEditing, setIsEditing] = useState(false);
  const [values, setValues] = useState(toForm(holder));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setValues(toForm(holder));
    setErrors({});
  }, [holder]);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const setField = (key, value) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setValues(toForm(holder));
    setErrors({});
  };

  const handleSubmit = async () => {
    const nextErrors = validateHolderForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      firstName: String(values.firstName || "").trim(),
      middleName: String(values.middleName || "").trim(),
      lastName: String(values.lastName || "").trim(),
      suffixName: String(values.suffixName || "").trim(),
      holderName: manualHolderDisplayName(values),
      startDate: values.startDate || null,
      endDate: values.endDate || null,
    };

    setSaving(true);
    try {
      await onSave(payload);
      onClose();
    } catch {
      // onSave reports the error; keep the drawer in edit mode.
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="pm-drawer-overlay force-light-theme"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="pm-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="phd-holder-view-title"
      >
        <header className="pm-drawer-head">
          <div>
            <p className="pm-drawer-eyebrow">
              {isEditing ? "Edit previous holder" : current ? "Current holder" : "Previous holder"}
            </p>
            <h2 id="phd-holder-view-title">{holder.fullName}</h2>
          </div>
          <button
            type="button"
            className="pm-drawer-close"
            aria-label="Close holder details"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="pm-drawer-body">
          {isEditing ? (
            <div className="phd-form-section">
              <p className="phd-form-section-title">Plantilla Position</p>
              <div className="phd-form-grid">
                <label className="phd-field is-wide" htmlFor="phd-holder-position">
                  <span>Position Title</span>
                  <input
                    id="phd-holder-position"
                    type="text"
                    className="phd-input"
                    value={position?.positionTitle || ""}
                    readOnly
                  />
                </label>
                <label className="phd-field" htmlFor="phd-holder-item">
                  <span>Plantilla Item No.</span>
                  <input
                    id="phd-holder-item"
                    type="text"
                    className="phd-input"
                    value={position?.itemNumber || ""}
                    readOnly
                  />
                </label>
                <label className="phd-field" htmlFor="phd-holder-office">
                  <span>Office / Unit</span>
                  <input
                    id="phd-holder-office"
                    type="text"
                    className="phd-input"
                    value={position?.officeAssignment || position?.operatingUnit || ""}
                    readOnly
                  />
                </label>
              </div>

              <p className="phd-form-section-title">Previous Incumbent</p>
              <div className="phd-form-grid">
                <label className="phd-field" htmlFor="phd-holder-first">
                  <span>First Name <em className="phd-required">*</em></span>
                  <input
                    id="phd-holder-first"
                    type="text"
                    autoFocus
                    className={`phd-input${errors.firstName ? " is-invalid" : ""}`}
                    value={values.firstName || ""}
                    onChange={(event) => setField("firstName", event.target.value)}
                  />
                  {errors.firstName && <span className="phd-field-error">{errors.firstName}</span>}
                </label>
                <label className="phd-field" htmlFor="phd-holder-middle">
                  <span>Middle Name</span>
                  <input
                    id="phd-holder-middle"
                    type="text"
                    className="phd-input"
                    value={values.middleName || ""}
                    onChange={(event) => setField("middleName", event.target.value)}
                  />
                </label>
                <label className="phd-field" htmlFor="phd-holder-last">
                  <span>Last Name <em className="phd-required">*</em></span>
                  <input
                    id="phd-holder-last"
                    type="text"
                    className={`phd-input${errors.lastName ? " is-invalid" : ""}`}
                    value={values.lastName || ""}
                    onChange={(event) => setField("lastName", event.target.value)}
                  />
                  {errors.lastName && <span className="phd-field-error">{errors.lastName}</span>}
                </label>
                <label className="phd-field" htmlFor="phd-holder-suffix">
                  <span>Suffix</span>
                  <input
                    id="phd-holder-suffix"
                    type="text"
                    className="phd-input"
                    value={values.suffixName || ""}
                    placeholder="e.g. Jr., III"
                    onChange={(event) => setField("suffixName", event.target.value)}
                  />
                </label>

                <div className="phd-field">
                  <DatePicker
                    name="startDate"
                    label="Service Start Date"
                    required
                    value={values.startDate}
                    error={errors.startDate}
                    onChange={(event) => setField("startDate", event.target.value)}
                  />
                  {errors.startDate && <span className="phd-field-error">{errors.startDate}</span>}
                </div>
                <div className="phd-field">
                  <DatePicker
                    name="endDate"
                    label="Service End Date"
                    allowClear
                    value={values.endDate}
                    error={errors.endDate}
                    onChange={(event) => setField("endDate", event.target.value)}
                  />
                  {errors.endDate && <span className="phd-field-error">{errors.endDate}</span>}
                </div>
              </div>
            </div>
          ) : (
            <dl className="pm-detail-grid">
              <div className="pm-detail-item">
                <dt>Position Title</dt>
                <dd>{holder.positionTitle || "Not recorded"}</dd>
              </div>
              <div className="pm-detail-item">
                <dt>Service Period</dt>
                <dd>
                  {formatServiceDate(holder.startDate) || "Not recorded"}
                  {" — "}
                  {holder.endDate ? formatServiceDate(holder.endDate) : "Present"}
                </dd>
              </div>
              <div className="pm-detail-item">
                <dt>Record Type</dt>
                <dd>{current ? "Current holder" : "Previous holder"}</dd>
              </div>
              <div className="pm-detail-item is-wide">
                <dt>Record Source</dt>
                <dd>{holder.source}</dd>
              </div>
            </dl>
          )}
        </div>

        <footer className="phd-modal-foot">
          {isEditing ? (
            <>
              <Button variant="secondary" onClick={handleCancelEdit} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSubmit} disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </>
          ) : (
            <>
              {editable && (
                <Button variant="secondary" onClick={() => setIsEditing(true)}>
                  Edit Holder
                </Button>
              )}
              <Button variant="primary" onClick={onClose}>
                Close
              </Button>
            </>
          )}
        </footer>
      </aside>
    </div>,
    document.body,
  );
}

function toForm(holder) {
  return {
    firstName: holder.firstName || "",
    middleName: holder.middleName || "",
    lastName: holder.lastName || "",
    suffixName: holder.suffixName || "",
    holderName: holder.holderName || holder.fullName || "",
    startDate: holder.startDate || "",
    endDate: holder.endDate || "",
  };
}
