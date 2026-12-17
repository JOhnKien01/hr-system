import { X } from "lucide-react";
import { formatDisplayDate } from "../../utils/date";
import {
  particularDateGroups,
  sharedRemarkText,
  formatIsoLabel,
  formatIsoLabels,
} from "../../utils/leaveParticulars";
import "../../styles/components/ConfirmDialog.css";

const ENTRY_TYPE_LABELS = {
  accrual: "Monthly Credit",
  leave_usage: "Leave Usage",
  credit_adjustment: "Credit Adjustment",
  balance_correction: "Balance Correction",
};

const PARTICULAR_LABELS = [
  { key: "vlFlDays", label: "FL/ML days" },
  { key: "slDays", label: "SL days" },
  { key: "vlDays", label: "VL days" },
  { key: "splDays", label: "SPL days" },
  { key: "wlDays", label: "WL days" },
  { key: "utDays", label: "UT days" },
  { key: "othersDays", label: "Others" },
];

export default function LeaveRecordDetails({ record, onClose }) {
  if (!record) return null;
  const entryType =
    ENTRY_TYPE_LABELS[String(record.entryType || "").toLowerCase()] ||
    record.entryType ||
    record.transactionType ||
    "—";

  const number = (value) =>
    value === null || value === undefined || value === ""
      ? "—"
      : Number(value).toFixed(3);
  const text = (value) =>
    value === null || value === undefined || value === "" ? "—" : String(value);

  const coveredPeriod =
    record.periodStart && record.periodEnd
      ? `${formatIsoLabel(record.periodStart)} – ${formatIsoLabel(record.periodEnd)}`
      : record.periodStart || record.periodEnd || "—";

  const dateTaken = record.dateTaken
    ? formatDisplayDate(record.dateTaken)
    : record.effectiveDate
      ? formatDisplayDate(record.effectiveDate)
      : "—";

  const groups = particularDateGroups(record.particularDates);
  const remark = sharedRemarkText(record.particularRemarks);

  const generalRows = [
    ["Period", record.period || "—"],
    ["Particulars", record.particulars || "—"],
    ["Covered Period", coveredPeriod],
    ["Date Taken", dateTaken],
    ["Reference", text(record.reference)],
    ["Entry Type", entryType],
    ["Transaction Type", text(record.transactionType)],
    ["Leave Type", text(record.leaveType)],
    ["Days Present", number(record.daysPresent)],
    ["Table III Credit", number(record.tableIIICredit)],
    ["Attendance Ref.", text(record.attendanceReference)],
    ["Created", text(record.createdAt)],
    ["Updated", text(record.updatedAt)],
  ];

  return (
    <div className="leave-modal-overlay" onClick={onClose}>
      <div className="leave-modal" onClick={(e) => e.stopPropagation()}>
        <div className="leave-modal__header">
          <h3>Leave Record Details</h3>
          <button
            type="button"
            className="leave-modal__close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="leave-modal__body">
          <div className="leave-review-grid">
            {generalRows.map(([label, value]) => (
              <div key={label}>
                <strong>{label}:</strong> {value}
              </div>
            ))}
          </div>

          <div className="leave-detail-group leave-detail-group--vl">
            <h4>Vacation Leave (VL)</h4>
            <div className="leave-review-grid">
              <div>
                <strong>VL Earned:</strong> {record.vlEarned === null || record.vlEarned === undefined || record.vlEarned === "" ? "—" : Number(record.vlEarned).toFixed(2)}
              </div>
              <div>
                <strong>VL Abs w/ Pay:</strong>{" "}
                {record.vlAbsWithPay ? Number(record.vlAbsWithPay).toFixed(3) : "—"}
              </div>
              <div>
                <strong>VL Abs w/o Pay:</strong> {text(record.vlAbsWithoutPay)}
              </div>
              <div>
                <strong>VL Balance:</strong> {number(record.vlBalance)}
              </div>
              <div>
                <strong>FL/ML days:</strong> {number(record.vlFlDays)}
              </div>
            </div>
          </div>

          <div className="leave-detail-group leave-detail-group--sl">
            <h4>Sick Leave (SL)</h4>
            <div className="leave-review-grid">
              <div>
                <strong>SL Earned:</strong> {record.slEarned === null || record.slEarned === undefined || record.slEarned === "" ? "—" : Number(record.slEarned).toFixed(2)}
              </div>
              <div>
                <strong>SL Abs w/ Pay:</strong>{" "}
                {record.slAbsWithPay ? Number(record.slAbsWithPay).toFixed(3) : "—"}
              </div>
              <div>
                <strong>SL Abs w/o Pay:</strong> {text(record.slAbsWithoutPay)}
              </div>
              <div>
                <strong>SL Balance:</strong> {number(record.slBalance)}
              </div>
              <div>
                <strong>SL days:</strong> {number(record.slDays)}
              </div>
            </div>
          </div>

          <div className="leave-detail-group">
            <h4>Particulars (day counts)</h4>
            <div className="leave-review-grid">
              {PARTICULAR_LABELS.map(({ key, label }) => (
                <div key={key}>
                  <strong>{label}:</strong> {number(record[key])}
                </div>
              ))}
            </div>
          </div>

          <div className="leave-detail-group">
            <h4>Date &amp; Action</h4>
            {groups.length === 0 && !remark ? (
              <p className="leave-annual-note">No leave dates recorded.</p>
            ) : (
              <>
                {groups.map((group) => (
                  <div
                    key={group.key}
                    className="leave-dates-line"
                    style={{ "--leave-particular-color": group.color }}
                  >
                    <span className="leave-dates-line-dot" aria-hidden="true" />
                    <b>{group.short}</b>
                    <span className="leave-dates-line-value">
                      {formatIsoLabels(group.dates)}
                    </span>
                  </div>
                ))}
                {remark && (
                  <div className="leave-dates-remark">Remarks: {remark}</div>
                )}
              </>
            )}
          </div>
        </div>
        <div className="leave-modal__footer confirm-actions">
          <button type="button" className="confirm-cancel-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
