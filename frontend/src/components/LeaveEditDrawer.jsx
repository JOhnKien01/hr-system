import { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { showError } from "../utils/toast";
import DatePicker from "./DatePicker";
import "../styles/components/ConfirmDialog.css";

function toNum(value) {
  const number = parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

function round3(value) {
  return Number(Number(value).toFixed(3));
}

// A ledger line holds ONE leave type (a VL line or an SL line). The grouped
// row the table renders carries both columns, so the line's own values are
// read from the column that matches its leave type.
function lineValues(record) {
  const isVl = record?.leaveType === "VL";
  return {
    earned: toNum(isVl ? record?.vlEarned : record?.slEarned),
    absenceWithPay: toNum(isVl ? record?.vlAbsWithPay : record?.slAbsWithPay),
    absenceWithoutPay: toNum(isVl ? record?.vlAbsWithoutPay : record?.slAbsWithoutPay),
  };
}

export default function LeaveEditDrawer({ record, onClose, onSave }) {
  const [earned, setEarned] = useState(String(lineValues(record).earned || ""));
  const [absenceWithPay, setAbsenceWithPay] = useState(
    String(lineValues(record).absenceWithPay || ""),
  );
  const [absenceWithoutPay, setAbsenceWithoutPay] = useState(
    String(lineValues(record).absenceWithoutPay || ""),
  );
  const [particulars, setParticulars] = useState(record?.particulars || "");
  const [reference, setReference] = useState(record?.reference || "");
  const [dateTaken, setDateTaken] = useState(record?.dateTaken || record?.effectiveDate || "");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const isVl = record?.leaveType === "VL";
  const leaveLabel = isVl ? "Vacation Leave (VL)" : "Sick Leave (SL)";

  // The balance shown on the row is the running balance AFTER this line, so
  // the balance before it is that value minus the line's own effect.
  const runningBalance = toNum(isVl ? record?.vlBalance : record?.slBalance);
  const original = lineValues(record);
  const previousBalance = round3(
    runningBalance - (original.earned - original.absenceWithPay),
  );

  const newEarned = toNum(earned);
  const newAbsenceWithPay = toNum(absenceWithPay);
  const newAbsenceWithoutPay = toNum(absenceWithoutPay);
  const newBalance = round3(previousBalance + newEarned - newAbsenceWithPay);

  const validate = () => {
    const next = {};
    if (!particulars.trim()) next.particulars = "Particulars are required.";
    if (!reason.trim() || reason.trim().length < 5) {
      next.reason = "Enter a reason for the edit (at least 5 characters).";
    }
    if (earned !== "" && !Number.isFinite(Number(earned))) {
      next.earned = "Earned credits must be a valid number.";
    }
    if (absenceWithPay !== "" && !Number.isFinite(Number(absenceWithPay))) {
      next.absenceWithPay = "Absence with pay must be a valid number.";
    }
    if (absenceWithoutPay !== "" && !Number.isFinite(Number(absenceWithoutPay))) {
      next.absenceWithoutPay = "Absence without pay must be a valid number.";
    }
    if (Number(earned || 0) < 0) next.earned = "Earned credits must not be negative.";
    if (Number(absenceWithPay || 0) < 0) {
      next.absenceWithPay = "Absence with pay must not be negative.";
    }
    if (Number(absenceWithoutPay || 0) < 0) {
      next.absenceWithoutPay = "Absence without pay must not be negative.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (submitting) return;
    if (!validate()) return;
    setSubmitting(true);
    try {
      await onSave?.({
        leaveType: record.leaveType,
        earned: newEarned,
        absenceWithPay: newAbsenceWithPay,
        absenceWithoutPay: newAbsenceWithoutPay,
        particulars: particulars.trim(),
        referenceNumber: reference.trim(),
        effectiveDate: dateTaken || "",
        reason: reason.trim(),
      });
      onClose?.();
    } catch (err) {
      showError(err?.message || "Failed to save the leave ledger entry.");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="leave-drawer-root" onClick={onClose}>
      <div className="leave-drawer-backdrop" aria-hidden="true" />
      <div
        className="leave-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Edit Leave Ledger Entry"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="leave-drawer__header">
          <div>
            <h2>Edit Leave Ledger Entry</h2>
            <p>Correct a typo in this line. The previous values are kept in its change history.</p>
          </div>
          <button type="button" className="leave-drawer__close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="leave-drawer__body">
          <div className="leave-edit-section">
            <h3 className="leave-form-section__title">{leaveLabel}</h3>
            <div className="leave-field">
              <label>Earned</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={earned}
                onChange={(e) => setEarned(e.target.value)}
              />
              {errors.earned && <div className="leave-field__error">{errors.earned}</div>}
            </div>
            <div className="leave-field">
              <label>Absence Under With Pay</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={absenceWithPay}
                onChange={(e) => setAbsenceWithPay(e.target.value)}
              />
              {errors.absenceWithPay && (
                <div className="leave-field__error">{errors.absenceWithPay}</div>
              )}
            </div>
            <div className="leave-field">
              <label>Absence Under Without Pay</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={absenceWithoutPay}
                onChange={(e) => setAbsenceWithoutPay(e.target.value)}
              />
              {errors.absenceWithoutPay && (
                <div className="leave-field__error">{errors.absenceWithoutPay}</div>
              )}
            </div>
          </div>

          <div className="leave-edit-section">
            <h3 className="leave-form-section__title">Transaction Information</h3>
            <div className="leave-field">
              <label>Particulars / Remarks</label>
              <input
                type="text"
                value={particulars}
                onChange={(e) => setParticulars(e.target.value)}
              />
              {errors.particulars && (
                <div className="leave-field__error">{errors.particulars}</div>
              )}
            </div>
            <div className="leave-field">
              <label>Date Taken</label>
              <DatePicker
                name="dateTaken"
                value={dateTaken}
                onChange={(e) => setDateTaken(e.target.value)}
                allowClear
              />
            </div>
            <div className="leave-field">
              <label>Reference Number</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
            <div className="leave-field">
              <label>Reason for the change</label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Wrong number of days entered"
              />
              {errors.reason && <div className="leave-field__error">{errors.reason}</div>}
            </div>
          </div>

          <div className="leave-projected-balance">
            <div className="leave-projected-balance__title">Balance (read-only)</div>
            <div className="leave-review-grid">
              <div><strong>Previous Balance:</strong> {previousBalance.toFixed(3)}</div>
              <div><strong>Earned:</strong> {newEarned.toFixed(3)}</div>
              <div><strong>Absence With Pay:</strong> {newAbsenceWithPay.toFixed(3)}</div>
              <div><strong>Absence Without Pay:</strong> {newAbsenceWithoutPay.toFixed(3)}</div>
              <div className="leave-balance-preview__result">
                <strong>New Balance:</strong> {newBalance.toFixed(3)}
              </div>
            </div>
            <p className="leave-balance-preview__note">
              Absence without pay is recorded but does not reduce leave credits.
            </p>
          </div>
        </div>

        <div className="leave-drawer__footer confirm-actions">
          <button type="button" className="confirm-cancel-btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="button" className="confirm-primary-btn" onClick={handleSave} disabled={submitting}>
            {submitting ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
