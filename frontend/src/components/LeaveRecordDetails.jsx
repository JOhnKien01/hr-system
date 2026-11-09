import { X } from "lucide-react";
import { formatDisplayDate } from "../utils/date";

export default function LeaveRecordDetails({ record, onClose }) {
  if (!record) return null;
  return (
    <div className="leave-modal-overlay" onClick={onClose}>
      <div className="leave-modal" onClick={(e) => e.stopPropagation()}>
        <div className="leave-modal__header">
          <h3>Leave Record Details</h3>
          <button type="button" className="leave-modal__close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="leave-modal__body">
          <div className="leave-review-grid">
            <div><strong>ID:</strong> {record.id}</div>
            <div><strong>Entry Type:</strong> {record.entryType}</div>
            <div><strong>Effective Date:</strong> {formatDisplayDate(record.effectiveDate)}</div>
            <div><strong>Particulars:</strong> {record.particulars || "—"}</div>
            <div><strong>Reference:</strong> {record.reference || "—"}</div>
            <div><strong>VL Earned:</strong> {Number(record.vlEarned || 0).toFixed(3)}</div>
            <div><strong>VL Abs w/ Pay:</strong> {Number(record.vlAbsWithPay || 0).toFixed(3)}</div>
            <div><strong>VL Abs w/o Pay:</strong> {Number(record.vlAbsWithoutPay || 0).toFixed(3)}</div>
            <div><strong>VL Adjustment:</strong> {Number(record.vlAdjustment || 0).toFixed(3)}</div>
            <div><strong>VL Balance:</strong> {Number(record.vlBalance || 0).toFixed(3)}</div>
            <div><strong>SL Earned:</strong> {Number(record.slEarned || 0).toFixed(3)}</div>
            <div><strong>SL Abs w/ Pay:</strong> {Number(record.slAbsWithPay || 0).toFixed(3)}</div>
            <div><strong>SL Abs w/o Pay:</strong> {Number(record.slAbsWithoutPay || 0).toFixed(3)}</div>
            <div><strong>SL Adjustment:</strong> {Number(record.slAdjustment || 0).toFixed(3)}</div>
            <div><strong>SL Balance:</strong> {Number(record.slBalance || 0).toFixed(3)}</div>
          </div>
        </div>
        <div className="leave-modal__footer">
          <button type="button" className="box-cancel-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
