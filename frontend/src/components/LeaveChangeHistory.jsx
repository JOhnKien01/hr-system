import { X } from "lucide-react";
import { getLeaveRecordHistory } from "../utils/leaveRecordsService";

export default function LeaveChangeHistory({ employeeId, record, onClose }) {
  if (!record) return null;
  const history = getLeaveRecordHistory(employeeId, record.id);
  return (
    <div className="leave-modal-overlay" onClick={onClose}>
      <div className="leave-modal" onClick={(e) => e.stopPropagation()}>
        <div className="leave-modal__header">
          <h3>Change History</h3>
          <button type="button" className="leave-modal__close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="leave-modal__body">
          {history.length === 0 && <div className="leave-empty">No change history for this record.</div>}
          {history.map((h, i) => (
            <div key={i} className="leave-history-entry">
              <div><strong>{h.at}</strong></div>
              <div>Reason: {h.reason}</div>
            </div>
          ))}
        </div>
        <div className="leave-modal__footer">
          <button type="button" className="box-cancel-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
