import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import usePermission from "../../hooks/usePermission";
import { Plus, X } from "lucide-react";
import {
  createLeaveLedgerEntry,
  deleteLeaveLedgerEntry,
  editLeaveLedgerEntry,
  getEmployeeLeaveLedger,
} from "../../api/leaveApi";
import LeaveSummaryCards from "./LeaveSummaryCards";
import LeaveLedgerTable from "./LeaveLedgerTable";
import LeaveYearSection from "./LeaveYearSection";
import LeaveRecordDetails from "./LeaveRecordDetails";
import LeaveChangeHistory from "./LeaveChangeHistory";
import SelectDropdown from "../ui/SelectDropdown";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import DatePicker from "../ui/DatePicker";
import LoadStateMessage from "../ui/LoadStateMessage";
import PageLoader from "../ui/PageLoader";
import { showError, showSuccess } from "../../utils/toast";
import { projectLedger, ledgerStartBalances } from "../../utils/leaveLedgerCalc";
import { useRegisterRefresh } from "../../context/RefreshContext";
import "../../styles/components/LeaveRecords.css";

export default function LeaveRecordsTab({
  employeeId,
  readOnly = false,
  suspensionRestricted = false,
  suspensionStart = null,
  suspensionEnd = null,
}) {
  const canLeaveLedger = usePermission("employees", "leaveLedgerAdd");
  const addRestricted = readOnly || !canLeaveLedger;
  const deleteRestricted = readOnly || suspensionRestricted;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [selectedYear, setSelectedYear] = useState(null);
  // Each click of Add increments this; the table opens a blank row for it.
  const [newRowRequest, setNewRowRequest] = useState(0);
  const [viewRecord, setViewRecord] = useState(null);
  const [historyRecord, setHistoryRecord] = useState(null);
  // The table projects balances live while a row is being edited; the cards
  // above it follow the same figures instead of lagging behind the save.
  const [liveBalances, setLiveBalances] = useState(null);
  const [monetizeType, setMonetizeType] = useState(null);
  const [monetizeDays, setMonetizeDays] = useState("");
  const [monetizeDate, setMonetizeDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [monetizeReason, setMonetizeReason] = useState("");
  const [monetizeError, setMonetizeError] = useState("");
  const [monetizeSaving, setMonetizeSaving] = useState(false);
  const requestId = useRef(0);

  const loadLedger = useCallback(async (id, year) => {
    const currentRequest = requestId.current + 1;
    requestId.current = currentRequest;
    setLoading(true);
    setError(null);
    try {
      const response = await getEmployeeLeaveLedger(id, year);
      if (requestId.current !== currentRequest) return;
      setData(response);
      setSelectedYear((current) => {
        const years = (response.years || []).map(String);
        return current && years.includes(String(current)) ? current : String(response.year);
      });
    } catch (err) {
      if (requestId.current === currentRequest) setError(err.message);
    } finally {
      if (requestId.current === currentRequest) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!employeeId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ledger fetch for the active employee/year
    loadLedger(employeeId, selectedYear);
  }, [employeeId, selectedYear, refresh, loadLedger]);

  // A leave event for the currently open employee re-runs this loader only.
  useRegisterRefresh("leave", useCallback(() => setRefresh((n) => n + 1), []));

  // Data from the previously opened employee must never be shown while the
  // new employee's ledger is loading.
  const visibleData = data && String(data.employeeId) === String(employeeId) ? data : null;
  const years = useMemo(() => {
    if (visibleData?.years?.length) return visibleData.years;
    return visibleData?.year ? [String(visibleData.year)] : [];
  }, [visibleData]);
  const activeYear = selectedYear || visibleData?.year || years[0];
  const records = visibleData?.records || [];
  const summary = visibleData?.summary || { vl: 0, sl: 0 };
  const recordsByYear = visibleData?.recordsByYear || {};
  // Opening (carried-forward) balance for each year, so a historical table can
  // show the previous year's closing total beneath its header.
  const openingBalancesByYear = useMemo(() => {
    const result = {};
    const sortedYears = [...years].map(String).sort((a, b) => Number(a) - Number(b));
    let closing = null;
    for (const year of sortedYears) {
      const recs = recordsByYear[year] || [];
      const opening = closing
        ? { vl: closing.vl, sl: closing.sl }
        : recs.length
          ? ledgerStartBalances(recs)
          : { vl: 0, sl: 0 };
      result[year] = opening;
      const projected = projectLedger(recs, opening);
      const last = projected.length ? projected[projected.length - 1] : null;
      closing = last
        ? { vl: last.vlBalance, sl: last.slBalance }
        : opening;
    }
    return result;
  }, [years, recordsByYear]);
  const otherYears = years.filter((year) => String(year) !== String(activeYear));
  const currentYear = visibleData?.currentPeriod?.slice(0, 4);
  const caption = activeYear && currentYear && Number(activeYear) < Number(currentYear)
    ? `Balance as of ${activeYear}`
    : "Current available balance";
  // A new row opens on the month after the last recorded period for the year
  // being viewed, so the calendar lands on the next free month instead of
  // always January. Falls back to the current month (current year) or
  // January (past year) when the year has no entries yet.
  const activeYearRecords = recordsByYear?.[String(activeYear)] || records || [];
  const lastPeriod = activeYearRecords.reduce((latest, record) => {
    const candidate = String(record?.period || record?.periodStart?.slice(0, 7) || "").trim();
    return /^\d{4}-\d{2}$/.test(candidate) && candidate > latest ? candidate : latest;
  }, "");
  let defaultPeriod;
  if (!activeYear) {
    defaultPeriod = new Date().toISOString().slice(0, 7);
  } else if (lastPeriod) {
    const [year, month] = lastPeriod.split("-").map(Number);
    const next = new Date(Date.UTC(year, month, 1)); // month is 0-based offset +1
    const nextPeriod = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
    defaultPeriod = nextPeriod.startsWith(String(activeYear))
      ? nextPeriod
      : `${activeYear}-12`;
  } else if (String(activeYear) === String(visibleData?.currentPeriod?.slice(0, 4))) {
    defaultPeriod = visibleData.currentPeriod;
  } else {
    defaultPeriod = `${activeYear}-01`;
  }

  const reload = useCallback(() => setRefresh((value) => value + 1), []);

  // Stable, and it ignores identical figures so the table's effect cannot
  // re-render the tab in a loop.
  const handleBalancesChange = useCallback((balances) => {
    setLiveBalances((previous) =>
      previous && previous.vl === balances.vl && previous.sl === balances.sl
        ? previous
        : balances
    );
  }, []);

  // Called by the table after the inline row passes its own validation; the
  // server remains the authority on amounts, period and balances.
  const handleCreate = async (payload) => {
    if (addRestricted) return;
    await createLeaveLedgerEntry(employeeId, payload);
    showSuccess("Leave ledger entry saved.");
    reload();
  };

  // A grouped entry saves its VL and SL lines in turn: the backend edits one
  // line per request, but the user sees a single Save.
  const handleSaveEdit = async (recordId, payload) => {
    if (readOnly) return;
    const payloads = Array.isArray(payload) ? payload : [payload];
    for (const line of payloads) {
      await editLeaveLedgerEntry(employeeId, recordId, line);
    }
    showSuccess("Leave ledger entry updated.");
    reload();
  };

  const handleDeleteEntry = async (recordId, payload) => {
    if (deleteRestricted) return;
    await deleteLeaveLedgerEntry(employeeId, recordId, payload);
    showSuccess("Leave ledger entry deleted.");
    reload();
  };

  const handleRowAction = (action, record) => {
    if (action === "view") setViewRecord(record);
    if (action === "history") setHistoryRecord(record);
  };

  const monetizeBalance = monetizeType === "VL"
    ? (liveBalances ? liveBalances.vl : summary.vl)
    : monetizeType === "SL"
      ? (liveBalances ? liveBalances.sl : summary.sl)
      : 0;

  const openMonetize = (type) => {
    if (addRestricted) return;
    if (!visibleData) {
      showError("The leave ledger is still loading. Please try again.");
      return;
    }
    const bal = type === "VL"
      ? (liveBalances ? liveBalances.vl : summary.vl)
      : (liveBalances ? liveBalances.sl : summary.sl);
    if (Number(bal || 0) <= 3) {
      showError("Monetization requires a balance of 3 days.", { key: "leave" });
      return;
    }
    setMonetizeType(type);
    setMonetizeDays("");
    setMonetizeDate(new Date().toISOString().slice(0, 10));
    setMonetizeReason("");
    setMonetizeError("");
  };

  const closeMonetize = () => {
    if (monetizeSaving) return;
    setMonetizeType(null);
    setMonetizeDays("");
    setMonetizeReason("");
    setMonetizeError("");
  };

  const submitMonetize = async () => {
    if (monetizeSaving || !monetizeType) return;
    const days = Number(monetizeDays);
    if (!Number.isFinite(days) || days <= 0) {
      setMonetizeError("Enter a valid number of days to monetize.");
      return;
    }
    if (days > 10 && monetizeReason.trim().length < 5) {
      setMonetizeError("A reason of at least 5 characters is required when monetizing more than 10 days.");
      return;
    }
    if (Number(monetizeBalance || 0) <= 3) {
      setMonetizeError("Monetization requires a balance above 3 days.");
      return;
    }
    if (Number(monetizeBalance || 0) - days <= 3) {
      setMonetizeError("Monetization must leave a balance of 3 days.");
      return;
    }
    if (days > Number(monetizeBalance || 0)) {
      setMonetizeError("Days to monetize cannot exceed the available balance.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(monetizeDate)) {
      setMonetizeError("Enter a valid monetization date.");
      return;
    }
    setMonetizeSaving(true);
    setMonetizeError("");
    try {
      const payload = {
        leaveType: monetizeType,
        transactionType: "LEAVE_DEDUCTION",
        period: monetizeDate.slice(0, 7),
        particulars: "Monetization",
        earned: 0,
        absenceWithPay: days,
        absenceWithoutPay: monetizeReason.trim() || null,
        effectiveDate: monetizeDate,
        dateTaken: monetizeDate,
      };
      await createLeaveLedgerEntry(employeeId, payload);
      showSuccess("Leave credits monetized.");
      closeMonetize();
      reload();
    } catch (err) {
      setMonetizeError(err?.message || "Failed to monetize leave credits.");
    } finally {
      setMonetizeSaving(false);
    }
  };

  const openAdd = () => {
    if (addRestricted) return;
    if (!visibleData) {
      showError("The leave ledger is still loading. Please try again.");
      return;
    }
    setNewRowRequest((value) => value + 1);
  };

  return (
    <div className="leave-records-tab">
      <div className="leave-ledger-panel">
        <div className="leave-ledger-header">
          <div className="leave-ledger-heading">
            <h3>Leave Ledger</h3>
         </div>
          <div className="leave-records-actions">
            <div className="leave-year-filter">
              <SelectDropdown
                id="leave-year-select"
                label="Year"
                value={String(activeYear || "")}
                options={years.map((year) => ({ value: String(year), label: String(year) }))}
                onChange={setSelectedYear}
              />
            </div>
            {!readOnly && (
              <button
                  type="button"
                  className="service-record-add-button"
                  onClick={openAdd}
                  disabled={addRestricted}
                >
                  <Plus size={17} />
                  Add Leave Ledger Entry
                </button>
            )}
          </div>
        </div>

        {loading && !visibleData ? (
          <PageLoader message="Loading leave ledger..." />
        ) : error ? (
          <LoadStateMessage
            variant="error"
            title="Couldn't load the leave ledger"
            detail={error}
          />
        ) : (
          <>
            <LeaveSummaryCards
              vlBalance={liveBalances ? liveBalances.vl : summary.vl}
              slBalance={liveBalances ? liveBalances.sl : summary.sl}
              caption={caption}
              annualOverview={visibleData?.annualOverview}
              onMonetize={addRestricted ? null : openMonetize}
            />

            <LeaveLedgerTable
              employeeId={employeeId}
              records={records}
              summary={summary}
              openingBalance={openingBalancesByYear[activeYear]}
              newRowRequest={newRowRequest}
              defaultPeriod={defaultPeriod}
              onCreate={handleCreate}
              onRowAction={handleRowAction}
              onSaveEdit={handleSaveEdit}
              onDeleteEntry={handleDeleteEntry}
              onBalancesChange={handleBalancesChange}
              readOnly={readOnly}
              suspensionRestricted={suspensionRestricted}
              suspensionStart={suspensionStart}
              suspensionEnd={suspensionEnd}
            />

            {otherYears.length > 0 && (
              <div className="leave-history-years">
                <h4>Historical Years</h4>
                {otherYears.map((year) => (
                  <LeaveYearSection
                    key={year}
                    year={year}
                    employeeId={employeeId}
                    records={recordsByYear[year] || []}
                    openingBalance={openingBalancesByYear[year]}
                    onRowAction={handleRowAction}
                    onSaveEdit={handleSaveEdit}
                    onDeleteEntry={handleDeleteEntry}
                    readOnly={readOnly}
                    suspensionRestricted={suspensionRestricted}
                    defaultOpen={false}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {viewRecord && (
        <LeaveRecordDetails record={viewRecord} onClose={() => setViewRecord(null)} />
      )}
      {historyRecord && (
        <LeaveChangeHistory
          employeeId={employeeId}
          record={historyRecord}
          onClose={() => setHistoryRecord(null)}
        />
      )}

      {monetizeType && (
        <div className="leave-modal-overlay" onClick={closeMonetize}>
          <div className="leave-modal" onClick={(e) => e.stopPropagation()}>
            <div className="leave-modal__header">
              <h3>
                Monetize {monetizeType === "VL" ? "Vacation Leave" : "Sick Leave"} Credits
              </h3>
              <button
                type="button"
                className="leave-modal__close"
                onClick={closeMonetize}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="leave-modal__body">
              <div className="leave-review-grid">
                <div>
                  <strong>Available balance:</strong> {Number(monetizeBalance || 0).toFixed(3)} days
                </div>
              </div>
              <div className="leave-monetize-field">
                <label htmlFor="monetize-days">Total days to monetize</label>
                <input
                  id="monetize-days"
                  type="number"
                  step="0.001"
                  min="0"
                  inputMode="decimal"
                  value={monetizeDays}
                  disabled={monetizeSaving}
                  onChange={(e) => setMonetizeDays(e.target.value)}
                />
              </div>
              <div className="leave-monetize-field">
                <label htmlFor="monetize-date">Date monetized</label>
                <DatePicker
                  id="monetize-date"
                  name="monetize-date"
                  value={monetizeDate}
                  forceBelow
                  onChange={(e) => setMonetizeDate(e.target.value)}
                />
              </div>
              {Number(monetizeDays || 0) > 10 && (
                <div className="leave-monetize-field">
                  <label htmlFor="monetize-reason">Reason (required for more than 10 days)</label>
                  <AutoGrowTextarea
                    id="monetize-reason"
                    value={monetizeReason}
                    disabled={monetizeSaving}
                    onChange={(e) => setMonetizeReason(e.target.value)}
                    placeholder="Enter reason"
                  />
                </div>
              )}
              {monetizeError && (
                <div className="leave-monetize-error">{monetizeError}</div>
              )}
            </div>
            <div className="leave-modal__footer confirm-actions">
              <button
                type="button"
                className="confirm-cancel-btn"
                onClick={closeMonetize}
                disabled={monetizeSaving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="confirm-ok-btn"
                onClick={submitMonetize}
                disabled={monetizeSaving}
              >
                {monetizeSaving ? "Saving..." : "Monetize"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
