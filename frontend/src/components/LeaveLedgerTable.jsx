import { useEffect, useRef, useState } from "react";
import { Ellipsis, Pencil, Eye, History } from "lucide-react";
import { formatDisplayDate } from "../utils/date";
import LeaveEditDrawer from "./LeaveEditDrawer";

export default function LeaveLedgerTable({ records, onRowAction, onSaveEdit, readOnly = false }) {
  const [contextMenu, setContextMenu] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const onDoc = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setContextMenu(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setContextMenu(null); };
    const onScroll = () => setContextMenu(null);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [contextMenu]);

  const openMenu = (e, record) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 150;
    let x = rect.right + 4;
    let y = rect.top;
    if (x + menuWidth > window.innerWidth) x = Math.max(8, rect.left - menuWidth - 4);
    if (y + menuHeight > window.innerHeight) y = Math.max(8, window.innerHeight - menuHeight - 8);
    setContextMenu({ record, x, y });
  };

  const handleSaveEdit = async (recordId, payload) => {
    await onSaveEdit?.(recordId, payload);
  };

  return (
    <div className="service-table-wrapper leave-ledger-wrapper">
      <table className="service-table leave-ledger">
        <colgroup>
          <col className="leave-col-period" />
          <col className="leave-col-particulars" />
          <col className="leave-col-vl-earned" />
          <col className="leave-col-vl-abs-w-pay" />
          <col className="leave-col-vl-balance" />
          <col className="leave-col-vl-abs-w-o-pay" />
          <col className="leave-col-sl-earned" />
          <col className="leave-col-sl-abs-w-pay" />
          <col className="leave-col-sl-balance" />
          <col className="leave-col-sl-abs-w-o-pay" />
          <col className="leave-col-daction-date" />
          <col className="leave-col-daction-action" />
          <col className="service-col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>Period</th>
            <th rowSpan={2}>Particulars</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--vl">Vacation Leave (VL)</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--sl">Sick Leave (SL)</th>
            <th colSpan={2} rowSpan={1}>Date &amp; Action</th>
            <th rowSpan={2} className="service-actions-header"></th>
          </tr>
          <tr>
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--vl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--sl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub">Date Taken</th>
            <th className="leave-sub">Action / Reference</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id}>
              <td>{r.effectiveDate ? r.effectiveDate.slice(0, 7) : ""}</td>
              <td className="leave-particulars">{r.particulars}</td>
              <td>{Number(r.vlEarned || 0).toFixed(3)}</td>
              <td>{Number(r.vlAbsWithPay || 0).toFixed(3)}</td>
              <td className="leave-balance leave-balance--vl">{Number(r.vlBalance || 0).toFixed(3)}</td>
              <td>{Number(r.vlAbsWithoutPay || 0).toFixed(3)}</td>
              <td>{Number(r.slEarned || 0).toFixed(3)}</td>
              <td>{Number(r.slAbsWithPay || 0).toFixed(3)}</td>
              <td className="leave-balance leave-balance--sl">{Number(r.slBalance || 0).toFixed(3)}</td>
              <td>{Number(r.slAbsWithoutPay || 0).toFixed(3)}</td>
              <td>{r.effectiveDate ? formatDisplayDate(r.effectiveDate) : ""}</td>
              <td>{r.reference || ""}</td>
              <td className="service-record-actions">
                <div className="service-row-actions">
                  <button
                    type="button"
                    className="service-action-menu"
                    onClick={(e) => openMenu(e, r)}
                    aria-label="Record actions"
                  >
                    <Ellipsis size={16} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {records.length === 0 && (
            <tr>
              <td colSpan={13} className="leave-empty">
                No leave records for this year.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {contextMenu && (
        <div
          ref={menuRef}
          className="employee-context-menu"
          style={{ position: "fixed", left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={() => { onRowAction("view", contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><Eye size={15} /></span>
            <span>View Record</span>
          </button>
          {/* A monthly accrual covers BOTH leave types in one entry, so it has
              no single line to edit - post an adjustment instead. */}
          <button type="button" disabled={readOnly || contextMenu.record.transactionType === "ACCRUAL"} onClick={() => { setEditingRecord(contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><Pencil size={15} /></span>
            <span>Edit Record</span>
          </button>
          <div className="context-menu-divider" />
          <button type="button" onClick={() => { onRowAction("history", contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><History size={15} /></span>
            <span>View Change History</span>
          </button>
        </div>
      )}

      {editingRecord && (
        <LeaveEditDrawer
          record={editingRecord}
          onClose={() => setEditingRecord(null)}
          onSave={handleSaveEdit}
        />
      )}
    </div>
  );
}
