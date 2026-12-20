import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import Button from "../ui/Button";
import DatePicker from "../ui/DatePicker";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import { manualHolderDisplayName, validateHolderForm } from "../../utils/positionHistory";
import { formatSuffix } from "../../utils/personnelName";

import "../../styles/components/ConfirmDialog.css";
import "../../styles/pages/PositionHistoryDetail.css";

// Add / edit modal for a manually entered previous position holder.
// Manual holders are standalone historical records tied to the selected plantilla item.
export default function PositionHolderFormModal({
  mode = "add",
  initialValues,
  position,
  onClose,
  onSubmit,
}) {
  const editing = mode === "edit";
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});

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

  const handleSubmit = () => {
    const nextErrors = validateHolderForm(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSubmit({
      holderName: manualHolderDisplayName(values),
      firstName: String(values.firstName || "").trim(),
      middleName: String(values.middleName || "").trim(),
      lastName: String(values.lastName || "").trim(),
      suffixName: String(values.suffixName || "").trim(),
      startDate: values.startDate,
      endDate: values.endDate,
    });
  };

  return createPortal(
    <div
      className="phd-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="phd-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="phd-holder-modal-title"
      >
        <header className="phd-modal-head">
          <div className="phd-modal-heading">
            <h2 id="phd-holder-modal-title">
              {editing ? "Edit Previous Position Holder" : "Add Previous Position Holder"}
            </h2>
            <p className="phd-modal-sub">
              Historical records are saved to the position history table. The current holder
              is detected from employee records and is never changed here.
            </p>
          </div>
          <button
            type="button"
            className="phd-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <div className="phd-modal-body">
          <div className="phd-form-section">
            <p className="phd-form-section-title">Plantilla Position</p>
            <div className="phd-form-grid">
              <label className="phd-field is-wide" htmlFor="phd-holder-position">
                <span>Position Title</span>
                <input id="phd-holder-position" type="text" className="phd-input" value={position?.positionTitle || ""} readOnly />
              </label>
              <label className="phd-field" htmlFor="phd-holder-item">
                <span>Plantilla Item No.</span>
                <input id="phd-holder-item" type="text" className="phd-input" value={position?.itemNumber || ""} readOnly />
              </label>
              <label className="phd-field" htmlFor="phd-holder-office">
                <span>Office / Unit</span>
                <input id="phd-holder-office" type="text" className="phd-input" value={position?.officeAssignment || position?.operatingUnit || ""} readOnly />
              </label>
            </div>
          </div>

          <div className="phd-form-section">
            <p className="phd-form-section-title">Previous Incumbent</p>
            <div className="phd-form-grid">
              <label className="phd-field" htmlFor="phd-holder-first">
                <span>First Name <em className="phd-required">*</em></span>
                <input id="phd-holder-first" type="text" autoFocus className={`phd-input${errors.firstName ? " is-invalid" : ""}`} value={values.firstName || ""} onChange={(event) => setField("firstName", event.target.value)} />
                {errors.firstName && <span className="phd-field-error">{errors.firstName}</span>}
              </label>
              <label className="phd-field" htmlFor="phd-holder-middle">
                <span>Middle Name</span>
                <input id="phd-holder-middle" type="text" className="phd-input" value={values.middleName || ""} onChange={(event) => setField("middleName", event.target.value)} />
              </label>
              <label className="phd-field" htmlFor="phd-holder-last">
                <span>Last Name <em className="phd-required">*</em></span>
                <input id="phd-holder-last" type="text" className={`phd-input${errors.lastName ? " is-invalid" : ""}`} value={values.lastName || ""} onChange={(event) => setField("lastName", event.target.value)} />
                {errors.lastName && <span className="phd-field-error">{errors.lastName}</span>}
              </label>
              <label className="phd-field" htmlFor="phd-holder-suffix">
                <span>Suffix</span>
                <input id="phd-holder-suffix" type="text" className="phd-input" value={formatSuffix(values.suffixName || "")} placeholder="e.g. Jr., III" onChange={(event) => setField("suffixName", formatSuffix(event.target.value))} onKeyDown={(event) => { if (event.key === "Backspace" && (values.suffixName || "").trim()) { event.preventDefault(); setField("suffixName", ""); } }} />
              </label>

              <div className="phd-field">
                <DatePicker name="startDate" label="Service Start Date" required value={values.startDate} error={errors.startDate} onChange={(event) => setField("startDate", event.target.value)} />
                {errors.startDate && <span className="phd-field-error">{errors.startDate}</span>}
              </div>
              <div className="phd-field">
                <DatePicker name="endDate" label="Service End Date" allowClear value={values.endDate} error={errors.endDate} onChange={(event) => setField("endDate", event.target.value)} />
                {errors.endDate && <span className="phd-field-error">{errors.endDate}</span>}
              </div>


            </div>
          </div>
        </div>

        <footer className="phd-modal-foot">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            {editing ? "Save Changes" : "Add Holder"}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
