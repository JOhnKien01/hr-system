import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { showError } from "../utils/toast";

export default function LeaveEditDrawer({ record, onClose, onSave }) {
  const [entryType, setEntryType] = useState(record?.entryType || "leave_usage");
  const [category, setCategory] = useState(
    record?.vlAbsWithPay || record?.vlAbsWithoutPay || record?.vlAdjustment ? "VL" : "SL"
  );
  const [date, setDate] = useState(record?.effectiveDate || "");
  const [absWithPay, setAbsWithPay] = useState(record?.vlAbsWithPay || record?.slAbsWithPay || "");
  const [absWithoutPay, setAbsWithoutPay] = useState(record?.vlAbsWithoutPay || record?.slAbsWithoutPay || "");
  const [adjustment, setAdjustment] = useState(record?.vlAdjustment || record?.slAdjustment || "");
  const [particulars, setParticulars] = useState(record?.particulars || "");
  const [reference, setReference] = useState(record?.reference || "");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});

  const toNum = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };

  const isDirty = () => {
    if (entryType !== (record?.entryType || "leave_usage")) return true;
    if (date !== (record?.effectiveDate || "")) return true;
    if (particulars !== (record?.particulars || "")) return true;
    if (reference !== (record?.reference || "")) return true;
    if (String(absWithPay) !== String(record?.vlAbsWithPay || record?.slAbsWithPay || "")) return true;
    if (String(absWithoutPay) !== String(record?.vlAbsWithoutPay || record?.slAbsWithoutPay || "")) return true;
    if (String(adjustment) !== String(record?.vlAdjustment || record?.slAdjustment || "")) return true;
    if (reason.trim() !== "") return true;
    return false;
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (!isDirty()) onClose?.();
        else {
          // Unsaved changes: don't hard-close; user can press Cancel.
          // (No browser dialogs per requirements.)
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dirty-check helper is intentionally read from the current render
  }, [onClose]);

  // Prevent background scrolling while drawer is open.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const validate = () => {
    const e = {};
    if (!date) e.date = "Date is required.";
    if (entryType === "leave_usage") {
      if ((absWithPay === "" || Number(absWithPay) === 0) && (absWithoutPay === "" || Number(absWithoutPay) === 0)) {
        e.abs = "Enter absence days.";
      }
      if (absWithPay !== "" && (isNaN(absWithPay) || Number(absWithPay) < 0)) e.absWithPay = "Must be non-negative.";
      if (absWithoutPay !== "" && (isNaN(absWithoutPay) || Number(absWithoutPay) < 0)) e.absWithoutPay = "Must be non-negative.";
    } else {
      if (adjustment === "" || isNaN(adjustment)) e.adjustment = "Adjustment amount is required.";
      if (!reason.trim()) e.reason = "Reason is required.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    const base = {
      leaveType: category,
      transactionType: entryType === "leave_usage" ? "LEAVE_DEDUCTION" : "ADJUSTMENT",
      effectiveDate: date,
      particulars: particulars.trim(),
      referenceNumber: reference.trim(),
      earned: 0,
      absenceWithPay: 0,
      absenceWithoutPay: 0,
      reason: reason.trim(),
    };
    if (entryType === "leave_usage") {
      base.absenceWithPay = toNum(absWithPay);
      base.absenceWithoutPay = toNum(absWithoutPay);
    } else {
      base.earned = toNum(adjustment);
      base.particulars = reason.trim() + (particulars ? " — " + particulars.trim() : "");
    }
    try {
      await onSave?.(record.id, base, reason);
      onClose?.();
    } catch (err) {
      showError(err?.message || "Failed to save the correction.");
    }
  };

  const prevVl = record?.vlBalance || 0;
  const prevSl = record?.slBalance || 0;
  let projVl = prevVl;
  let projSl = prevSl;
  if (entryType === "leave_usage") {
    if (category === "VL") projVl = prevVl - toNum(absWithPay);
    else projSl = prevSl - toNum(absWithPay);
  } else {
    const amt = toNum(adjustment);
    if (category === "VL") projVl = prevVl + amt;
    else projSl = prevSl + amt;
  }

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
            <p>Update the details of the selected leave record.</p>
          </div>
          <button type="button" className="leave-drawer__close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="leave-drawer__body">
          <div className="leave-field">
            <label>Entry Type</label>
            <select value={entryType} onChange={(e) => setEntryType(e.target.value)}>
              <option value="leave_usage">Leave Usage</option>
              <option value="credit_adjustment">Leave Credit Adjustment</option>
              <option value="balance_correction">Leave Balance Correction</option>
            </select>
          </div>
          <div className="leave-field">
            <label>Transaction Date</label>
            <input type="date" value={(date || "").slice(0, 10)} onChange={(e) => setDate(e.target.value)} />
            {errors.date && <div className="leave-field__error">{errors.date}</div>}
          </div>
          <div className="leave-field">
            <label>Leave Category (VL or SL)</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="VL">Vacation Leave (VL)</option>
              <option value="SL">Sick Leave (SL)</option>
            </select>
          </div>

          {entryType === "leave_usage" && (
            <>
              <div className="leave-field">
                <label>Absence with Pay</label>
                <input type="number" step="0.001" min="0" value={absWithPay} onChange={(e) => setAbsWithPay(e.target.value)} />
                {errors.absWithPay && <div className="leave-field__error">{errors.absWithPay}</div>}
              </div>
              <div className="leave-field">
                <label>Absence without Pay</label>
                <input type="number" step="0.001" min="0" value={absWithoutPay} onChange={(e) => setAbsWithoutPay(e.target.value)} />
                {errors.absWithoutPay && <div className="leave-field__error">{errors.absWithoutPay}</div>}
              </div>
              {errors.abs && <div className="leave-field__error">{errors.abs}</div>}
            </>
          )}

          {(entryType === "credit_adjustment" || entryType === "balance_correction") && (
            <>
              <div className="leave-field">
                <label>{entryType === "credit_adjustment" ? "Adjustment Amount" : "Correction Amount"}</label>
                <input type="number" step="0.001" value={adjustment} onChange={(e) => setAdjustment(e.target.value)} />
                {errors.adjustment && <div className="leave-field__error">{errors.adjustment}</div>}
              </div>
              <div className="leave-field">
                <label>Reason / Explanation</label>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
                {errors.reason && <div className="leave-field__error">{errors.reason}</div>}
              </div>
            </>
          )}

          <div className="leave-field">
            <label>Particulars</label>
            <input type="text" value={particulars} onChange={(e) => setParticulars(e.target.value)} />
          </div>
          <div className="leave-field">
            <label>Date &amp; Action / Reference</label>
            <input type="text" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>

          <div className="leave-projected-balance">
            <div className="leave-projected-balance__title">Projected Balances (read-only)</div>
            <div className="leave-review-grid">
              <div><strong>Previous Balance:</strong> VL {prevVl.toFixed(3)} / SL {prevSl.toFixed(3)}</div>
              <div><strong>Deductions / Adjustments:</strong> {entryType === "leave_usage" ? toNum(absWithPay).toFixed(3) : toNum(adjustment).toFixed(3)}</div>
              <div><strong>Projected Balance:</strong> VL {projVl.toFixed(3)} / SL {projSl.toFixed(3)}</div>
            </div>
          </div>
        </div>

        <div className="leave-drawer__footer">
          <button type="button" className="box-cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="box-save-btn" onClick={handleSave}>
            Save Changes
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
