import { useRef, useState } from "react";
import { X } from "lucide-react";
import DatePicker from "../ui/DatePicker";
import ConfirmDialog from "../ui/ConfirmDialog";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import { formatEmployeeName } from "../../utils/display";
import "../../styles/components/Promote.css";

export default function SuspensionForm({ employee, suspension = null, onClose, onSubmit, saving = false }) {
  const [startDate, setStartDate] = useState(suspension?.start_date || "");
  const [endDate, setEndDate] = useState(suspension?.end_date || "");
  const [remarks, setRemarks] = useState(suspension?.remarks || "");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [idempotencyKey] = useState(() =>
    suspension ? null : `suspension-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const [fieldErrors, setFieldErrors] = useState({});
  const dirtyRef = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const employeeName =
    employee?.fullName ||
    formatEmployeeName(employee) ||
    "";

  const handleClose = () => {
    if (isSubmittingRef.current) return;
    if (dirtyRef.current && !isSubmittingRef.current) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const validate = () => {
    const next = {};
    if (!startDate) next.startDate = "Start date is required.";
    if (endDate && startDate && endDate < startDate) {
      next.endDate = "End date cannot be earlier than the start date.";
    }
    if ((remarks || "").length > 255) {
      next.remarks = "Remarks must be 255 characters or fewer.";
    }
    return next;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmittingRef.current) return;
    setError("");
    const next = validate();
    if (Object.keys(next).length) {
      setFieldErrors(next);
      return;
    }
    setFieldErrors({});
    const nextRemarks = (remarks || "").slice(0, 255);

    setIsSubmitting(true);
    isSubmittingRef.current = true;
    try {
      await onSubmit({
        start_date: startDate,
        end_date: endDate || null,
        remarks: nextRemarks || null,
        idempotencyKey,
      });
      onClose();
    } catch (err) {
      // The backend answers validation failures with { error, fields }. Show
      // those on the exact input so the administrator can see which date was
      // rejected; server, network and auth failures keep the banner.
      const backendFields = err?.fields || {};
      const mapped = {};
      if (backendFields.suspension_start) mapped.startDate = backendFields.suspension_start;
      if (backendFields.suspension_end) mapped.endDate = backendFields.suspension_end;
      if (backendFields.remarks) mapped.remarks = backendFields.remarks;
      if (Object.keys(mapped).length) {
        setFieldErrors(mapped);
      } else {
        setError(err?.message || "Failed to save suspension.");
      }
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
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
              <h2>{suspension ? "Edit Suspension" : "Add Suspension"}</h2>
            </div>
            <button type="button" className="promote-close-button" onClick={handleClose} disabled={saving || isSubmitting}>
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
                  <h3>Suspension Details</h3>
                </div>

                <div className="promote-grid">
                  <div className="promote-field">
                    <label>
                      Start Date <span className="promote-required-mark">*</span>
                    </label>
                    <DatePicker
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        markDirty();
                        setStartDate(e.target.value);
                        setFieldErrors((p) => ({ ...p, startDate: undefined }));
                      }}
                    />
                    {fieldErrors.startDate && (
                      <small className="promote-field-error">{fieldErrors.startDate}</small>
                    )}
                  </div>

                  <div className="promote-field">
                    <label>End Date</label>
                    <DatePicker
                      type="date"
                      value={endDate}
                      onChange={(e) => {
                        markDirty();
                        setEndDate(e.target.value);
                        setFieldErrors((p) => ({ ...p, endDate: undefined }));
                      }}
                    />
                    {fieldErrors.endDate && (
                      <small className="promote-field-error">{fieldErrors.endDate}</small>
                    )}
                  </div>

                  <div className="promote-field promote-full-width">
                    <label>Remarks</label>
                    {/* Shared auto-grow field: the height follows the remarks
                        (grows while typing, shrinks when text is deleted) and
                        the manual drag handle is off. Styling, padding and
                        validation are unchanged. */}
                    <AutoGrowTextarea
                      value={remarks}
                      onChange={(e) => {
                        markDirty();
                        setRemarks(e.target.value);
                        setFieldErrors((p) => ({ ...p, remarks: undefined }));
                      }}
                      rows={4}
                      maxLength={255}
                      placeholder="Enter remarks..."
                    />
                    {fieldErrors.remarks && (
                      <small className="promote-field-error">{fieldErrors.remarks}</small>
                    )}
                  </div>
                </div>
              </div>

              <div className="promote-actions">
                <button type="button" className="promote-cancel" onClick={handleClose} disabled={saving || isSubmitting}>
                  Cancel
                </button>
                <button type="submit" className="promote-submit" disabled={saving || isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Saving...
                    </>
                  ) : (
                    suspension ? "Save Changes" : "Add Suspension"
                  )}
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
