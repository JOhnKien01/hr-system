import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { getLeaveEntryHistory } from "../../api/leaveApi";
import "../../styles/components/ConfirmDialog.css";

export default function LeaveChangeHistory({ employeeId, record, onClose }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const loadHistory = useCallback(async (id, entryId) => {
    const currentRequest = requestId.current + 1;
    requestId.current = currentRequest;
    setLoading(true);
    setError("");
    try {
      const rows = await getLeaveEntryHistory(id, entryId);
      if (requestId.current === currentRequest) setHistory(rows);
    } catch (err) {
      if (requestId.current === currentRequest) setError(err.message);
    } finally {
      if (requestId.current === currentRequest) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- correction history fetch for the selected ledger entry
    if (record?.id) loadHistory(employeeId, record.id);
  }, [employeeId, record?.id, loadHistory]);

  if (!record) return null;
  return (
    <div className="leave-modal-overlay" onClick={onClose}>
      <div className="leave-modal" onClick={(e) => e.stopPropagation()}>
        <div className="leave-modal__header">
          <h3>Change History</h3>
          <button type="button" className="leave-modal__close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="leave-modal__body">
          {loading && <div className="leave-empty">Loading change history...</div>}
          {!loading && error && <div className="leave-empty">{error}</div>}
          {!loading && !error && history.length === 0 && (
            <div className="leave-empty">No corrections recorded for this entry.</div>
          )}
          {!loading && !error && history.map((entry) => (
            <div key={`${entry.kind}-${entry.id}`} className="leave-history-entry">
              <div><strong>{entry.at}</strong></div>
              <div>Reason: {entry.reason}</div>
              <div>
                {entry.kind === "edit" ? "Edited" : "Adjusted"}{" "}
                {entry.leaveType ? `${entry.leaveType} · ` : ""}
                {entry.period ? `${entry.period} · ` : ""}
                earned {Number(entry.earned).toFixed(3)}, without pay{" "}
                {entry.absenceWithoutPay === null || entry.absenceWithoutPay === undefined || entry.absenceWithoutPay === ""
                  ? "—"
                  : String(entry.absenceWithoutPay)}
                {entry.actor ? ` · by ${entry.actor}` : ""}
              </div>
            </div>
          ))}
        </div>
        <div className="leave-modal__footer confirm-actions">
          <button type="button" className="confirm-cancel-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
