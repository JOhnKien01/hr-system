import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { showError, showSuccess } from "../../utils/toast";
import { updateContractServiceRecord } from "../../api/contractApi";
import { formatDisplayDate } from "../../utils/date";
import ServiceRecordAuthDialog from "../service-records/ServiceRecordAuthDialog";
import useServiceRecordAuth from "../../hooks/useServiceRecordAuth";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";

// Contract record editor — Remarks-only: Date Hired, End of Contract and
// the record identity are read-only display values and can never change
// through this modal. Contract dates change through the Renew Contract
// workflow only.
export default function EditContractRecordModal({ record, employeeId, onClose, onSaved }) {
  const [reason, setReason] = useState(record?.separation_cause || "");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const { authPrompt, requireAuth, finishAuth } = useServiceRecordAuth();

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const validate = () => {
    const next = {};
    const trimmed = reason.trim();
    if (trimmed.length > 255) {
      next.reason = "Reason / Remarks must be 255 characters or fewer.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (busy) return;
    if (!validate()) {
      showError("Please correct the highlighted fields.", { key: "edit-contract" });
      return;
    }
    const passcode = await requireAuth("save your changes to this contract record");
    if (!passcode) return;

    setBusy(true);
    try {
      await updateContractServiceRecord(
        employeeId,
        record.record_id,
        { separation_cause: reason.trim() || null },
        passcode,
      );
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
    <>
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
                <label>Date Hired</label>
                <p className="manage-contract-readonly">{(record?.date_from ?? "").slice(0, 10) ? formatDisplayDate(record.date_from) : "Not set"}</p>
              </div>
              <div className="manage-contract-field">
                <label>Date of Separation / End of Contract</label>
                <p className="manage-contract-readonly">{(record?.date_to ?? "").slice(0, 10) ? formatDisplayDate(record.date_to) : "Present"}</p>
              </div>
              <div className="manage-contract-field manage-contract-full">
                <label>Reason / Remarks</label>
                <AutoGrowTextarea maxHeight={240} className="manage-contract-textarea" value={reason} onChange={(e) => { setReason(e.target.value); setErrors((p) => ({ ...p, reason: "" })); }} />
                {errors.reason && <p className="manage-contract-error">{errors.reason}</p>}
              </div>
            </div>
          </div>
          <div className="manage-contract-footer">
            <button type="button" className="manage-contract-cancel" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="button" className="manage-contract-submit" onClick={handleSave} disabled={busy}>{busy ? "Saving…" : "Save Changes"}</button>
          </div>
        </div>
      </div>
      <ServiceRecordAuthDialog
        open={Boolean(authPrompt)}
        action={authPrompt?.action}
        onVerified={finishAuth}
        onCancel={() => finishAuth(null)}
      />
    </>,
    document.body
  );
}
