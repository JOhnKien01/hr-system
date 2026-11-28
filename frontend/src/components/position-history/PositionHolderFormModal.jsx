import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import DatePicker from "../DatePicker";
import AutoGrowTextarea from "../AutoGrowTextarea";
import { validateHolderForm } from "../../utils/positionHistory";

import "../../styles/components/ConfirmDialog.css";

// Add / edit modal for a manually entered previous position holder.
// Writes go through the existing manual-holder endpoints; detected holders and
// employee records are never changed here.
export default function PositionHolderFormModal({
  mode = "add",
  initialValues,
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
      holderName: values.holderName.trim(),
      positionTitle: values.positionTitle.trim(),
      appointmentPeriod: values.appointmentPeriod.trim(),
      officeAssignment: values.officeAssignment.trim(),
      plantillaItemNumber: values.plantillaItemNumber.trim(),
      positionId: values.positionId.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      remarks: values.remarks.trim(),
    });
  };

  return createPortal(
    <div
      className="phd-modal-overlay force-light-theme"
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
          <div className="phd-form-grid">
            <label className="phd-field is-wide" htmlFor="phd-holder-name">
              <span>
                Full Name <em className="phd-required">*</em>
              </span>
              <input
                id="phd-holder-name"
                type="text"
                autoFocus
                className={`phd-input${errors.holderName ? " is-invalid" : ""}`}
                value={values.holderName}
                placeholder="e.g. Juan D. Cruz"
                onChange={(event) => setField("holderName", event.target.value)}
              />
              {errors.holderName && <span className="phd-field-error">{errors.holderName}</span>}
            </label>

            <label className="phd-field is-wide" htmlFor="phd-holder-position">
              <span>Position Title</span>
              <input
                id="phd-holder-position"
                type="text"
                className="phd-input"
                value={values.positionTitle}
                placeholder="Position held at the time"
                onChange={(event) => setField("positionTitle", event.target.value)}
              />
            </label>

            <label className="phd-field" htmlFor="phd-holder-appointment">
              <span>Appointment Period</span>
              <input
                id="phd-holder-appointment"
                type="text"
                className="phd-input"
                value={values.appointmentPeriod}
                placeholder="e.g. Permanent"
                onChange={(event) => setField("appointmentPeriod", event.target.value)}
              />
            </label>

            <label className="phd-field" htmlFor="phd-holder-office">
              <span>Office Assignment</span>
              <input
                id="phd-holder-office"
                type="text"
                className="phd-input"
                value={values.officeAssignment}
                placeholder="Office recorded at the time"
                onChange={(event) => setField("officeAssignment", event.target.value)}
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

            <label className="phd-field is-wide" htmlFor="phd-holder-remarks">
              <span>Remarks</span>
              <AutoGrowTextarea
                id="phd-holder-remarks"
                rows={3}
                className="phd-input"
                value={values.remarks}
                placeholder="e.g. Promoted to a higher position, retired, resigned, transferred"
                onChange={(event) => setField("remarks", event.target.value)}
              />
            </label>
          </div>
        </div>

        <footer className="phd-modal-foot">
          <button type="button" className="confirm-cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="confirm-primary-btn" onClick={handleSubmit}>
            {editing ? "Save Changes" : "Add Holder"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
