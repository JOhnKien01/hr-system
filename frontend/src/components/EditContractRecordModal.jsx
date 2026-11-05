import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, CalendarDays } from "lucide-react";
import { showError, showSuccess } from "../utils/toast";
import { updateContractServiceRecord } from "../api/contractApi";
import { formatDisplayDate } from "../utils/date";

export default function EditContractRecordModal({ record, employeeId, onClose, onSaved }) {
  const [dateFrom, setDateFrom] = useState((record?.date_from || "").slice(0, 10));
  const [dateTo, setDateTo] = useState((record?.date_to || "").slice(0, 10));
  const [reason, setReason] = useState(record?.separation_cause || "");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const validate = () => {
    const next = {};
    if (!dateFrom) next.dateFrom = "Date Hired is required.";
    if (dateTo && dateFrom && dateTo < dateFrom) next.dateTo = "End of Contract must not precede Date Hired.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (busy) return;
    if (!validate()) {
      showError("Please correct the highlighted fields.", { key: "edit-contract" });
      return;
    }
    setBusy(true);
    try {
      await updateContractServiceRecord(employeeId, record.record_id, {
        date_from: dateFrom,
        date_to: dateTo || null,
        separation_cause: reason || null,
      });
      showSuccess("Contract record updated successfully.", { key: "edit-contract" });
      onSaved?.();
      onClose?.();
    } catch (err) {
      showError(err.message || "Could not update contract record.", { key: "edit-contract" });
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="manage-contract-overlay force-light-theme" onMouseDown={() => { if (!busy) onClose?.(); }}>
      <div className="manage-contract-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <div className="manage-contract-header">
          <div className="manage-contract-header-content">
            <h2>Edit Contract Record</h2>
          </div>
          <button type="button" className="manage-contract-close-button" onClick={onClose} disabled={busy} aria-label="Close"><X size={20} /></button>
        </div>
        <div className="manage-contract-modal-body">
          <div className="manage-contract-grid">
            <div className="manage-contract-field">
              <label>Date Hired <em className="required-mark">*</em></label>
              <div className="manage-contract-date-wrap">
                <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setErrors((p) => ({ ...p, dateFrom: "" })); }} className={errors.dateFrom ? "invalid" : undefined} />
                <CalendarDays size={14} className="manage-contract-date-icon" />
              </div>
              {errors.dateFrom && <p className="manage-contract-error">{errors.dateFrom}</p>}
            </div>
            <div className="manage-contract-field">
              <label>Date of Separation / End of Contract</label>
              <div className="manage-contract-date-wrap">
                <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setErrors((p) => ({ ...p, dateTo: "" })); }} className={errors.dateTo ? "invalid" : undefined} />
                <CalendarDays size={14} className="manage-contract-date-icon" />
              </div>
              {errors.dateTo && <p className="manage-contract-error">{errors.dateTo}</p>}
            </div>
            <div className="manage-contract-field manage-contract-full">
              <label>Reason / Remarks</label>
              <textarea className="manage-contract-textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="manage-contract-footer">
          <button type="button" className="manage-contract-cancel" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="manage-contract-submit" onClick={handleSave} disabled={busy}>{busy ? "Saving…" : "Save Changes"}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}