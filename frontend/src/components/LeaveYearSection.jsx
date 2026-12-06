import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import LeaveLedgerTable from "./LeaveLedgerTable";

export default function LeaveYearSection({
  year,
  employeeId,
  records,
  openingBalance = null,
  onRowAction,
  onSaveEdit,
  onDeleteEntry,
  readOnly = false,
  suspensionRestricted = false,
  defaultOpen = false,
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="leave-year-section">
      <button type="button" className="leave-year-toggle" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <span>{year}</span>
        <span className="leave-year-count">{records.length} entries</span>
      </button>
      {open && (
        <LeaveLedgerTable
          employeeId={employeeId}
          records={records}
          openingBalance={openingBalance}
          onRowAction={onRowAction}
          onSaveEdit={onSaveEdit}
          onDeleteEntry={onDeleteEntry}
          readOnly={readOnly}
          suspensionRestricted={suspensionRestricted}
        />
      )}
    </div>
  );
}
