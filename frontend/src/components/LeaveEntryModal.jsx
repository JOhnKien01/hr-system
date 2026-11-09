import { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { showError } from "../utils/toast";

const ENTRY_TYPES = [
  { value: "leave_usage", label: "Leave Usage" },
  { value: "credit_adjustment", label: "Leave Credit Adjustment" },
  { value: "balance_correction", label: "Leave Balance Correction" },
];

function toNum(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

export default function LeaveEntryModal({ employeeId, onClose, onSave, projected, initial }) {
  const [step, setStep] = useState("form");
  const [entryType, setEntryType] = useState(initial?.entryType || "leave_usage");
  const [category, setCategory] = useState(
    initial?.vlAbsWithPay || initial?.vlAbsWithoutPay || initial?.vlAdjustment ? "VL" : "VL"
  );
  const [date, setDate] = useState(initial?.effectiveDate || new Date().toISOString().slice(0, 10));
  const [absWithPay, setAbsWithPay] = useState(initial ? (initial.vlAbsWithPay || initial.slAbsWithPay || "") : "");
  const [absWithoutPay, setAbsWithoutPay] = useState(initial ? (initial.vlAbsWithoutPay || initial.slAbsWithoutPay || "") : "");
  const [adjustment, setAdjustment] = useState(initial ? (initial.vlAdjustment || initial.slAdjustment || "") : "");
  const [reason, setReason] = useState("");
  const [particulars, setParticulars] = useState(initial?.particulars || "");
  const [reference, setReference] = useState(initial?.reference || "");
  const [errors, setErrors] = useState({});

  const validate = () => {
    const e = {};
    if (!date) e.date = "Date is required.";
    if (entryType === "leave_usage") {
      if (absWithPay === "" && absWithoutPay === "") e.abs = "Enter absence days.";
      if (absWithPay !== "" && (isNaN(absWithPay) || Number(absWithPay) < 0)) e.absWithPay = "Must be non-negative.";
      if (absWithoutPay !== "" && (isNaN(absWithoutPay) || Number(absWithoutPay) < 0)) e.absWithoutPay = "Must be non-negative.";
    } else {
      if (adjustment === "" || isNaN(adjustment)) e.adjustment = "Adjustment amount is required.";
      if (!reason.trim()) e.reason = "Reason is required.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const buildPayload = () => {
    const base = {
      entryType,
      effectiveDate: date,
      particulars: particulars.trim(),
      reference: reference.trim(),
      vlEarned: 0, vlAbsWithPay: 0, vlAbsWithoutPay: 0, vlAdjustment: 0,
      slEarned: 0, slAbsWithPay: 0, slAbsWithoutPay: 0, slAdjustment: 0,
    };
    if (entryType === "leave_usage") {
      if (category === "VL") {
        base.vlAbsWithPay = toNum(absWithPay);
        base.vlAbsWithoutPay = toNum(absWithoutPay);
      } else {
        base.slAbsWithPay = toNum(absWithPay);
        base.slAbsWithoutPay = toNum(absWithoutPay);
      }
    } else {
      const amt = toNum(adjustment);
      if (category === "VL") base.vlAdjustment = amt;
      else base.slAdjustment = amt;
      base.particulars = reason.trim() + (particulars ? " — " + particulars.trim() : "");
    }
    return base;
  };

  const handleNext = () => {
    if (!validate()) return;
    setStep("review");
  };

  const handleConfirm = () => {
    try {
      onSave(buildPayload());
      onClose();
    } catch (err) {
      showError(err?.message || "Failed to save entry.");
    }
  };

  const payload = buildPayload();
  const prevVl = projected?.vl ?? 0;
  const prevSl = projected?.sl ?? 0;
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
    <div className="overlay force-light-theme" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="form-header">
            <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
              <X />
            </button>
            <h2 className="form-title">{step === "form" ? "Add Leave Ledger Entry" : "Review Leave Entry"}</h2>
          </div>
        </div>
        <div className="modal-body">
          {step === "form" && (
            <div>
              <div className="leave-field">
                <label>Entry Type</label>
                <select value={entryType} onChange={(e) => setEntryType(e.target.value)}>
                  {ENTRY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div className="leave-field">
                <label>Leave Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="VL">Vacation Leave (VL)</option>
                  <option value="SL">Sick Leave (SL)</option>
                </select>
              </div>
              <div className="leave-field">
                <label>Effective Date</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                {errors.date && <div className="leave-field__error">{errors.date}</div>}
              </div>

              {entryType === "leave_usage" && (
                <>
                  <div className="leave-field">
                    <label>Absence with Pay (days)</label>
                    <input type="number" step="0.001" min="0" value={absWithPay} onChange={(e) => setAbsWithPay(e.target.value)} />
                    {errors.absWithPay && <div className="leave-field__error">{errors.absWithPay}</div>}
                  </div>
                  <div className="leave-field">
                    <label>Absence without Pay (days)</label>
                    <input type="number" step="0.001" min="0" value={absWithoutPay} onChange={(e) => setAbsWithoutPay(e.target.value)} />
                    {errors.absWithoutPay && <div className="leave-field__error">{errors.absWithoutPay}</div>}
                  </div>
                  {errors.abs && <div className="leave-field__error">{errors.abs}</div>}
                </>
              )}

              {(entryType === "credit_adjustment" || entryType === "balance_correction") && (
                <>
                  <div className="leave-field">
                    <label>{entryType === "credit_adjustment" ? "Adjustment Amount (days)" : "Correction Amount (days)"}</label>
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
            </div>
          )}

          {step === "review" && (
            <div className="leave-review-grid">
              <div><strong>Entry Type:</strong> {ENTRY_TYPES.find((t) => t.value === entryType)?.label}</div>
              <div><strong>Transaction Date:</strong> {date}</div>
              <div><strong>Leave Category:</strong> {category === "VL" ? "Vacation Leave (VL)" : "Sick Leave (SL)"}</div>
              {entryType === "leave_usage" && (
                <>
                  <div><strong>Absence with Pay:</strong> {toNum(absWithPay).toFixed(3)}</div>
                  <div><strong>Absence without Pay:</strong> {toNum(absWithoutPay).toFixed(3)}</div>
                </>
              )}
              {(entryType === "credit_adjustment" || entryType === "balance_correction") && (
                <div><strong>Adjustment Amount:</strong> {toNum(adjustment).toFixed(3)}</div>
              )}
              <div><strong>Particulars:</strong> {particulars || "—"}</div>
              <div><strong>Reference:</strong> {reference || "—"}</div>
              <div><strong>Previous Balance:</strong> {category === "VL" ? prevVl.toFixed(3) : prevSl.toFixed(3)}</div>
              <div><strong>Projected Balance:</strong> {category === "VL" ? projVl.toFixed(3) : projSl.toFixed(3)}</div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
            {step === "form" && (
              <>
                <button type="button" className="box-cancel-btn" onClick={onClose}>Cancel</button>
                <button type="button" className="box-save-btn" onClick={handleNext}>Review</button>
              </>
            )}
            {step === "review" && (
              <>
                <button type="button" className="box-cancel-btn" onClick={onClose}>Cancel</button>
                <button type="button" className="box-cancel-btn" onClick={() => setStep("form")}>Back</button>
                <button type="button" className="box-save-btn" onClick={handleConfirm}>Confirm Save</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
