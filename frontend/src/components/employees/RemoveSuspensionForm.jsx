import { useRef, useState } from "react";
import { X } from "lucide-react";
import DatePicker from "../ui/DatePicker";
import SelectDropdown from "../ui/SelectDropdown";
import ConfirmDialog from "../ui/ConfirmDialog";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import { formatEmployeeName } from "../../utils/display";
import "../../styles/components/Promote.css";

const ACTIONS = [
  { value: "COMPLETED", label: "Completed Suspension" },
  { value: "LIFTED", label: "Early Lifting" },
];

export default function RemoveSuspensionForm({ employee, suspensionId, onClose, onSubmit, saving = false }) {
  const [removalDate, setRemovalDate] = useState("");
  const [action, setAction] = useState("COMPLETED");
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const dirtyRef = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const employeeName =
    employee?.fullName ||
    formatEmployeeName(employee) ||
    "";

  const handleClose = () => {
    if (dirtyRef.current && !saving) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const validate = () => {
    const next = {};
    if (!removalDate) next.removalDate = "Removal date is required.";
    if (!action) next.action = "Please select an action.";
    if ((remarks || "").length > 255) next.remarks = "Remarks must be 255 characters or fewer.";
    return next;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    const next = validate();
    if (Object.keys(next).length) {
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    const reason = `Removal date: ${removalDate}; Action: ${
      ACTIONS.find((a) => a.value === action)?.label || action
    }; ${remarks}`.trim();
    try {
      await onSubmit({ suspensionId, removalDate, action, remarks, reason });
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to remove suspension.");
    }
  };

  const markDirty = () => {
    dirtyRef.current = true;
  };

  return (
    <>
      <div className="promote-overlay force-light-theme">
        <div className="promote-modal">
          <div className="promote-header">
            <div className="promote-header-content">
              <h2>Remove Suspension</h2>
            </div>
            <button type="button" className="promote-close-button" onClick={handleClose} disabled={saving}>
              <X size={20} />
            </button>
          </div>

          <div className="promote-modal-body">
            <div className="promote-employee">
              <div className="promote-employee-info">
                <span>Employee</span>
                <strong>{employeeName || "—"}</strong>
              </div>
            </div>

            {error && <p className="promote-form-error">{error}</p>}

            <form className="promote-form" onSubmit={handleSubmit} autoComplete="off">
              <div className="promote-section">
                <div className="promote-section-header">
                  <span className="promote-section-number" aria-hidden="true">1</span>
                  <h3>Removal Details</h3>
                </div>

                <div className="promote-grid">
                  <div className="promote-field remove-suspension-field">
                    <label>
                      Removal Date <span className="promote-required-mark">*</span>
                    </label>
                    <DatePicker
                      type="date"
                      value={removalDate}
                      onChange={(e) => {
                        markDirty();
                        setRemovalDate(e.target.value);
                        setFieldErrors((p) => ({ ...p, removalDate: undefined }));
                      }}
                    />
                    {fieldErrors.removalDate && (
                      <small className="promote-field-error">{fieldErrors.removalDate}</small>
                    )}
                  </div>

                  <div className="promote-field remove-suspension-field">
                    {/* SelectDropdown renders its own label, so the required
                        mark is passed into it — one "Action *" label only. */}
                    <SelectDropdown
                      id="remove-suspension-action"
                      label={
                        <>
                          Action <span className="promote-required-mark">*</span>
                        </>
                      }
                      value={action}
                      options={ACTIONS}
                      onChange={(value) => {
                        markDirty();
                        setAction(value);
                        setFieldErrors((p) => ({ ...p, action: undefined }));
                      }}
                    />
                    {fieldErrors.action && (
                      <small className="promote-field-error">{fieldErrors.action}</small>
                    )}
                  </div>

                  <div className="promote-field promote-full-width">
                    <label>Remarks</label>
                    {/* Same auto-grow Remarks field as Add Suspension: grows
                        vertically with the text, shrinks on deletion, never
                        horizontally, and shows no manual resize handle. */}
                    <AutoGrowTextarea
                      value={remarks}
                      onChange={(e) => {
                        markDirty();
                        setRemarks(e.target.value);
                        setFieldErrors((p) => ({ ...p, remarks: undefined }));
                      }}
                      rows={4}
                      maxLength={255}
                      placeholder="Enter removal remarks..."
                    />
                    {fieldErrors.remarks && (
                      <small className="promote-field-error">{fieldErrors.remarks}</small>
                    )}
                  </div>
                </div>
              </div>

              <div className="promote-actions">
                <button type="button" className="promote-cancel" onClick={handleClose} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="promote-submit" disabled={saving}>
                  {saving ? "Removing…" : "Remove Suspension"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        message="You have unsaved edits. Discard them and close?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        danger
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>
  );
}
