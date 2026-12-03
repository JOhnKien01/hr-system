import { X } from "lucide-react";
import { formatDisplayDate } from "../utils/date";
import "../styles/components/ConfirmDialog.css";

const ENTRY_TYPE_LABELS = {
  accrual: "Monthly Credit",
  leave_usage: "Leave Usage",
  credit_adjustment: "Credit Adjustment",
  balance_correction: "Balance Correction",
};

export default function LeaveRecordDetails({ record, onClose }) {
  if (!record) return null;
  const entryType = ENTRY_TYPE_LABELS[record.entryType] || record.entryType || "—";
  const rows = [
    ["Period", record.period || "—"],
    ["Particulars", record.particulars || "—"],
    ["Date Taken", record.dateTaken ? formatDisplayDate(record.dateTaken) : "—"],
    ["Reference", record.reference || "—"],
    ["Entry Type", entryType],
  ];

  // ABS UND W/O PAY is free text, so it is shown as entered instead of being
  // formatted as an amount.
  const number = (value) => Number(value || 0).toFixed(3);
  const remarks = (value) => (value === null || value === undefined || value === "" ? "—" : String(value));

  const vlRows = [
    ["VL Earned", number(record.vlEarned)],
    ["VL Abs w/ Pay", number(record.vlAbsWithPay)],
    ["VL Abs w/o Pay", remarks(record.vlAbsWithoutPay)],
    ["VL Balance", number(record.vlBalance)],
  ];
  const slRows = [
    ["SL Earned", number(record.slEarned)],
    ["SL Abs w/ Pay", number(record.slAbsWithPay)],
    ["SL Abs w/o Pay", remarks(record.slAbsWithoutPay)],
    ["SL Balance", number(record.slBalance)],
  ];

  return (
    <div className="leave-modal-overlay" onClick={onClose}>
      <div className="leave-modal" onClick={(e) => e.stopPropagation()}>
        <div className="leave-modal__header">
          <h3>Leave Record Details</h3>
          <button type="button" className="leave-modal__close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="leave-modal__body">
          <div className="leave-review-grid">
            {rows.map(([label, value]) => (
              <div key={label}>
                <strong>{label}:</strong> {value}
              </div>
            ))}
          </div>

          <div className="leave-detail-group leave-detail-group--vl">
            <h4>Vacation Leave (VL)</h4>
            <div className="leave-review-grid">
              {vlRows.map(([label, value]) => (
                <div key={label}>
                  <strong>{label}:</strong> {value}
                </div>
              ))}
            </div>
          </div>

          <div className="leave-detail-group leave-detail-group--sl">
            <h4>Sick Leave (SL)</h4>
            <div className="leave-review-grid">
              {slRows.map(([label, value]) => (
                <div key={label}>
                  <strong>{label}:</strong> {value}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="leave-modal__footer confirm-actions">
          <button type="button" className="confirm-cancel-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
