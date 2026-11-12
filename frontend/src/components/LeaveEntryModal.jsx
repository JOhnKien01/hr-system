import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import DatePicker from "./DatePicker";
import { showError } from "../utils/toast";
import "../styles/components/ConfirmDialog.css";

function toNum(value) {
  const number = parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

function isValidDate(value) {
  return !value || /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export default function LeaveEntryModal({
  onClose,
  onSave,
  projected = {},
  employeeId,
  employeeName,
  reportingYear,
  initial,
}) {
  const [step, setStep] = useState("form");
  const [manualEmployeeName, setManualEmployeeName] = useState(initial?.employeeName || "");
  const [year, setYear] = useState(
    initial?.year || reportingYear || new Date().getFullYear(),
  );
  const [period, setPeriod] = useState(
    initial?.period || new Date().toISOString().slice(0, 7),
  );
  const [particulars, setParticulars] = useState(initial?.particulars || "");
  const [dateTaken, setDateTaken] = useState(initial?.effectiveDate || new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState(initial?.reference || "");
  const [category, setCategory] = useState(initial?.leaveType || "VL");
  const [vlValues, setVlValues] = useState({
    earned: initial?.leaveType === "VL" ? initial?.earned || "" : "",
    absenceWithPay: initial?.leaveType === "VL" ? initial?.absenceWithPay || "" : "",
    absenceWithoutPay: initial?.leaveType === "VL" ? initial?.absenceWithoutPay || "" : "",
  });
  const [slValues, setSlValues] = useState({
    earned: initial?.leaveType === "SL" ? initial?.earned || "" : "",
    absenceWithPay: initial?.leaveType === "SL" ? initial?.absenceWithPay || "" : "",
    absenceWithoutPay: initial?.leaveType === "SL" ? initial?.absenceWithoutPay || "" : "",
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (period) setYear(period.slice(0, 4));
  }, [period]);

  const activeValues = category === "VL" ? vlValues : slValues;
  const setActiveValues = category === "VL" ? setVlValues : setSlValues;
  const previousBalance = category === "VL" ? Number(projected?.vl || 0) : Number(projected?.sl || 0);
  const earned = toNum(activeValues.earned);
  const absenceWithPay = toNum(activeValues.absenceWithPay);
  const absenceWithoutPay = toNum(activeValues.absenceWithoutPay);
  const newBalance = Number((previousBalance + earned - absenceWithPay).toFixed(3));

  const validate = () => {
    const nextErrors = {};
    if (!period || !/^\d{4}-\d{2}$/.test(period)) nextErrors.period = "Select a valid period.";
    if (!particulars.trim()) nextErrors.particulars = "Particulars / remarks are required.";
    if (!isValidDate(dateTaken)) nextErrors.dateTaken = "Enter a valid date taken.";
    if (employeeId == null && !manualEmployeeName.trim()) {
      nextErrors.employeeName = "Employee name is required.";
    }
    if (year && (Number(year) < 1900 || Number(year) > 2100)) {
      nextErrors.year = "Enter a valid reporting year.";
    }
    if (activeValues.earned !== "" && !Number.isFinite(Number(activeValues.earned))) {
      nextErrors.earned = "Earned credits must be a valid number.";
    }
    if (activeValues.absenceWithPay !== "" && !Number.isFinite(Number(activeValues.absenceWithPay))) {
      nextErrors.absenceWithPay = "Absence with pay must be a valid number.";
    }
    if (activeValues.absenceWithoutPay !== "" && !Number.isFinite(Number(activeValues.absenceWithoutPay))) {
      nextErrors.absenceWithoutPay = "Absence without pay must be a valid number.";
    }
    if (Number(activeValues.earned || 0) < 0) nextErrors.earned = "Earned credits must not be negative.";
    if (Number(activeValues.absenceWithPay || 0) < 0) {
      nextErrors.absenceWithPay = "Absence with pay must not be negative.";
    }
    if (Number(activeValues.absenceWithoutPay || 0) < 0) {
      nextErrors.absenceWithoutPay = "Absence without pay must not be negative.";
    }
    if (earned === 0 && absenceWithPay === 0 && absenceWithoutPay === 0) {
      nextErrors.values = "Enter earned credits or absence days.";
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const buildPayload = () => {
    const hasAbsence = absenceWithPay > 0 || absenceWithoutPay > 0;
    return {
      leaveType: category,
      transactionType: hasAbsence ? "LEAVE_DEDUCTION" : "ADJUSTMENT",
      effectiveDate: dateTaken || `${period}-01`,
      period,
      particulars: particulars.trim(),
      referenceNumber: reference.trim(),
      earned,
      absenceWithPay,
      absenceWithoutPay,
      reason: "",
    };
  };

  const handleNext = () => {
    if (!validate()) return;
    setStep("review");
  };

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSave(buildPayload());
      onClose();
    } catch (err) {
      showError(err?.message || "Failed to save leave ledger entry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFieldChange = (field, value) => {
    setActiveValues((current) => ({ ...current, [field]: value }));
  };

  const displayName = employeeName || manualEmployeeName;

  return createPortal(
    <div className="overlay force-light-theme" onClick={onClose}>
      <div className="modal leave-entry-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="form-header">
            <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
              <X />
            </button>
            <h2 className="form-title">
              {step === "form" ? "Add Leave Ledger Entry" : "Review Leave Entry"}
            </h2>
          </div>
        </div>

        <div className="modal-body">
          {step === "form" && (
            <>
              <section className="leave-form-section">
                <h3 className="leave-form-section__title">Employee Information</h3>
                <div className="leave-form-grid">
                  <div className="leave-field">
                    <label>Employee Name</label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setManualEmployeeName(e.target.value)}
                      disabled={Boolean(employeeName)}
                      placeholder="Select or enter employee"
                    />
                    {errors.employeeName && <div className="leave-field__error">{errors.employeeName}</div>}
                  </div>
                  <div className="leave-field">
                    <label>Reporting Year</label>
                    <input
                      type="number"
                      min="1900"
                      max="2100"
                      value={year}
                      readOnly
                      disabled
                    />
                    {errors.year && <div className="leave-field__error">{errors.year}</div>}
                  </div>
                </div>
                <div className="leave-balance-reference">
                  <div className="leave-balance-reference__item">
                    <span>Current VL Balance</span>
                    <strong>{Number(projected?.vl || 0).toFixed(3)}</strong>
                  </div>
                  <div className="leave-balance-reference__item">
                    <span>Current SL Balance</span>
                    <strong>{Number(projected?.sl || 0).toFixed(3)}</strong>
                  </div>
                </div>
              </section>

              <section className="leave-form-section">
                <h3 className="leave-form-section__title">Transaction Information</h3>
                <div className="leave-form-grid">
                  <div className="leave-field">
                    <label>Period (Month / Year)</label>
                    <input
                      type="month"
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                    />
                    {errors.period && <div className="leave-field__error">{errors.period}</div>}
                  </div>
                  <div className="leave-field">
                    <label>Date Taken</label>
                    <DatePicker
                      name="dateTaken"
                      value={dateTaken}
                      onChange={(e) => setDateTaken(e.target.value)}
                      allowClear
                      error={errors.dateTaken}
                    />
                  </div>
                </div>
                <div className="leave-field">
                  <label>Particulars / Remarks</label>
                  <input
                    type="text"
                    value={particulars}
                    onChange={(e) => setParticulars(e.target.value)}
                    placeholder="Enter transaction particulars"
                  />
                  {errors.particulars && <div className="leave-field__error">{errors.particulars}</div>}
                </div>
                <div className="leave-field">
                  <label>Reference Number</label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Optional reference number"
                  />
                </div>
              </section>

              <section className="leave-form-section">
                <h3 className="leave-form-section__title">Leave Category Selection</h3>
                <div className="leave-category-tabs" role="tablist" aria-label="Leave category">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={category === "VL"}
                    className={`leave-category-tab${category === "VL" ? " leave-category-tab--active" : ""}`}
                    onClick={() => setCategory("VL")}
                  >
                    Vacation Leave (VL)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={category === "SL"}
                    className={`leave-category-tab${category === "SL" ? " leave-category-tab--active" : ""}`}
                    onClick={() => setCategory("SL")}
                  >
                    Sick Leave (SL)
                  </button>
                </div>

                <div className="leave-category-panel">
                  <h4 className="leave-category-panel__title">
                    {category === "VL" ? "Vacation Leave (VL) Inputs" : "Sick Leave (SL) Inputs"}
                  </h4>
                  <div className="leave-form-grid leave-form-grid--three">
                    <div className="leave-field">
                      <label>Earned</label>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={activeValues.earned}
                        onChange={(e) => handleFieldChange("earned", e.target.value)}
                      />
                      {errors.earned && <div className="leave-field__error">{errors.earned}</div>}
                    </div>
                    <div className="leave-field">
                      <label>Absence Under With Pay</label>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={activeValues.absenceWithPay}
                        onChange={(e) => handleFieldChange("absenceWithPay", e.target.value)}
                      />
                      {errors.absenceWithPay && <div className="leave-field__error">{errors.absenceWithPay}</div>}
                    </div>
                    <div className="leave-field">
                      <label>Absence Under Without Pay</label>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={activeValues.absenceWithoutPay}
                        onChange={(e) => handleFieldChange("absenceWithoutPay", e.target.value)}
                      />
                      {errors.absenceWithoutPay && (
                        <div className="leave-field__error">{errors.absenceWithoutPay}</div>
                      )}
                    </div>
                  </div>
                  {errors.values && <div className="leave-field__error">{errors.values}</div>}
                </div>
              </section>

              <section className="leave-form-section leave-balance-preview">
                <h3 className="leave-form-section__title">Balance Preview</h3>
                <div className="leave-review-grid">
                  <div><strong>Previous Balance:</strong> {previousBalance.toFixed(3)}</div>
                  <div><strong>Earned:</strong> {earned.toFixed(3)}</div>
                  <div><strong>Absence With Pay:</strong> {absenceWithPay.toFixed(3)}</div>
                  <div><strong>Absence Without Pay:</strong> {absenceWithoutPay.toFixed(3)}</div>
                  <div className="leave-balance-preview__result">
                    <strong>New Balance:</strong> {newBalance.toFixed(3)}
                  </div>
                </div>
                <p className="leave-balance-preview__note">
                  Absence without pay is recorded but does not reduce leave credits.
                </p>
              </section>
            </>
          )}

          {step === "review" && (
            <div className="leave-review-grid">
              <div><strong>Employee:</strong> {displayName || "—"}</div>
              <div><strong>Reporting Year:</strong> {year}</div>
              <div><strong>Period:</strong> {period}</div>
              <div><strong>Date Taken:</strong> {dateTaken || "—"}</div>
              <div><strong>Leave Category:</strong> {category === "VL" ? "Vacation Leave (VL)" : "Sick Leave (SL)"}</div>
              <div><strong>Earned:</strong> {earned.toFixed(3)}</div>
              <div><strong>Absence With Pay:</strong> {absenceWithPay.toFixed(3)}</div>
              <div><strong>Absence Without Pay:</strong> {absenceWithoutPay.toFixed(3)}</div>
              <div><strong>Particulars / Remarks:</strong> {particulars || "—"}</div>
              <div><strong>Reference Number:</strong> {reference || "—"}</div>
              <div><strong>Previous Balance:</strong> {previousBalance.toFixed(3)}</div>
              <div><strong>New Balance:</strong> {newBalance.toFixed(3)}</div>
            </div>
          )}
        </div>

        <div className="modal-footer leave-entry-modal__footer confirm-actions">
          {step === "form" && (
            <>
              <button type="button" className="confirm-cancel-btn" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button type="button" className="confirm-primary-btn" onClick={handleNext} disabled={submitting}>
                Review
              </button>
            </>
          )}
          {step === "review" && (
            <>
              <button type="button" className="confirm-cancel-btn" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button type="button" className="confirm-cancel-btn" onClick={() => setStep("form")} disabled={submitting}>
                Back
              </button>
              <button type="button" className="confirm-primary-btn" onClick={handleConfirm} disabled={submitting}>
                {submitting ? "Saving..." : "Confirm Save"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
