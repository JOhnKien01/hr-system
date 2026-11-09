import { useState, useMemo } from "react";
import { Plus, Calendar } from "lucide-react";
import {
  getEmployeeLeaveYears,
  getEmployeeLeaveRecords,
  computeBalances,
  getEmployeeLeaveBalance,
  createLeaveRecord,
  updateLeaveRecord,
  getLeaveRecordById,
} from "../utils/leaveRecordsService";
import LeaveSummaryCards from "./LeaveSummaryCards";
import LeaveLedgerTable from "./LeaveLedgerTable";
import LeaveYearSection from "./LeaveYearSection";
import LeaveEntryModal from "./LeaveEntryModal";
import LeaveRecordDetails from "./LeaveRecordDetails";
import LeaveChangeHistory from "./LeaveChangeHistory";
import { showSuccess } from "../utils/toast";
import "../styles/components/LeaveRecords.css";

export default function LeaveRecordsTab({ employeeId, readOnly = false }) {
  const [refresh, setRefresh] = useState(0);
  const [selectedYear, setSelectedYear] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [viewRecord, setViewRecord] = useState(null);
  const [historyRecord, setHistoryRecord] = useState(null);

  const years = useMemo(() => getEmployeeLeaveYears(employeeId), [employeeId, refresh]);
  const activeYear = selectedYear || years[0];

  const allRecords = useMemo(() => getEmployeeLeaveRecords(employeeId, null), [employeeId, refresh]);
  const computedAll = useMemo(() => computeBalances(allRecords), [allRecords]);
  const balance = useMemo(() => getEmployeeLeaveBalance(employeeId), [employeeId, refresh]);

  const selectedRecords = useMemo(
    () => computeBalances(getEmployeeLeaveRecords(employeeId, activeYear)),
    [employeeId, activeYear, refresh]
  );

  const otherYears = years.filter((y) => y !== activeYear);

  const handleCreate = (payload) => {
    createLeaveRecord(employeeId, payload);
    setAddOpen(false);
    showSuccess("Leave record added.");
    setRefresh((k) => k + 1);
  };

  const handleSaveEdit = async (recordId, payload) => {
    await updateLeaveRecord(employeeId, recordId, payload, "Edited via UI");
    showSuccess("Leave record updated.");
    setRefresh((k) => k + 1);
  };

  const handleRowAction = (action, record) => {
    if (action === "view") setViewRecord(record);
    if (action === "history") setHistoryRecord(record);
  };

  const projected = { vl: balance.vl, sl: balance.sl };

  return (
    <div className="leave-records-tab">
      <div className="leave-records-header">
        <h3 className="page-title">Leave Ledger</h3>
        <div className="leave-records-actions">
          <div className="leave-year-select">
            <Calendar size={16} />
            <select value={activeYear} onChange={(e) => setSelectedYear(e.target.value)}>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          {!readOnly && (
            <button type="button" className="service-record-add-button" onClick={() => setAddOpen(true)}>
              <Plus size={17} />
              Add Leave Ledger Entry
            </button>
          )}
        </div>
      </div>

      <LeaveSummaryCards vlBalance={balance.vl} slBalance={balance.sl} />

      <LeaveLedgerTable
        records={selectedRecords}
        onRowAction={handleRowAction}
        onSaveEdit={handleSaveEdit}
        readOnly={readOnly}
      />

      {otherYears.length > 0 && (
        <div className="leave-history-years">
          <h4>Historical Years</h4>
          {otherYears.map((y) => (
            <LeaveYearSection
              key={y}
              year={y}
              records={computeBalances(getEmployeeLeaveRecords(employeeId, y))}
              onRowAction={handleRowAction}
              defaultOpen={false}
            />
          ))}
        </div>
      )}

      {addOpen && (
        <LeaveEntryModal
          employeeId={employeeId}
          onClose={() => setAddOpen(false)}
          onSave={handleCreate}
          projected={projected}
        />
      )}
      {viewRecord && (
        <LeaveRecordDetails record={getLeaveRecordById(employeeId, viewRecord.id)} onClose={() => setViewRecord(null)} />
      )}
      {historyRecord && (
        <LeaveChangeHistory employeeId={employeeId} record={historyRecord} onClose={() => setHistoryRecord(null)} />
      )}
    </div>
  );
}
