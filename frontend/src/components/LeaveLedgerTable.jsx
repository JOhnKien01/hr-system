import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Check, Ellipsis, Eye, History, Loader2, Pencil, Trash2, X } from "lucide-react";
import { formatDisplayDate, formatMonthName, MONTH_NAMES } from "../utils/date";
import { dateInputValue } from "../utils/dateInput";
import {
  absenceWithPayOf,
  amountError,
  ledgerStartBalances,
  projectLedger,
} from "../utils/leaveLedgerCalc";
import { showError } from "../utils/toast";
import AutoGrowTextarea from "./AutoGrowTextarea";
import ConfirmDialog from "./ConfirmDialog";

function toNum(value) {
  const number = parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

// The PARTICULARS block is five leave-type day columns. VL/FL is the source of
// the Vacation Leave "Abs Und w/ Pay" figure and SL the source of the Sick
// Leave one; SPL, WL and Others stay informational.
const PARTICULARS_FIELDS = [
  { key: "vlFlDays", label: "VL/FL" },
  { key: "slDays", label: "SL" },
  { key: "splDays", label: "SPL" },
  { key: "wlDays", label: "WL" },
  { key: "othersDays", label: "Others" },
];

// The PARTICULARS count that feeds each leave type's own deduction. SPL, WL
// and Others have no linked absence.
const PARTICULAR_KEY = { VL: "vlFlDays", SL: "slDays" };
const ABSENCE_KEY = { VL: "vlAbsWithPay", SL: "slAbsWithPay" };

// A grouped row shows both VL and SL columns, but each ledger line belongs to
// one leave type. The editor works on one line at a time.
function lineValues(record, leaveType) {
  const isVl = leaveType === "VL";
  return {
    earned: toNum(isVl ? record?.vlEarned : record?.slEarned),
    absenceWithPay: absenceWithPayOf(record, leaveType),
    absenceWithoutPay: toNum(isVl ? record?.vlAbsWithoutPay : record?.slAbsWithoutPay),
    particulars: record?.particulars || "",
    reference: record?.reference || "",
    effectiveDate: dateInputValue(record?.dateTaken || record?.effectiveDate || ""),
  };
}

function lineId(record, leaveType) {
  const line = (record?.transactions || []).find(
    (transaction) => transaction.leaveType === leaveType
  );
  return line?.leaveLedgerId ?? record?.ledgerId ?? null;
}

function draftFrom(record, leaveType) {
  const values = lineValues(record, leaveType);
  return {
    earned: String(values.earned || ""),
    absenceWithPay: String(values.absenceWithPay || ""),
    absenceWithoutPay: String(values.absenceWithoutPay || ""),
    particulars: values.particulars,
    reference: values.reference,
    effectiveDate: values.effectiveDate,
    period: (values.effectiveDate || record?.period || "").slice(0, 7),
    reason: "",
    ...Object.fromEntries(
      PARTICULARS_FIELDS.map(({ key }) => [
        key,
        record?.[key] === null || record?.[key] === undefined ? "" : String(record[key]),
      ])
    ),
  };
}

function validateDraft(draft) {
  const errors = {};
  if (!draft.particulars.trim()) errors.particulars = "Particulars are required.";
  if (draft.reason.trim().length < 5) {
    errors.reason = "Enter a reason of at least 5 characters.";
  }

  // An empty amount is zero, not an error: opening a row whose stored absence
  // is 0 must not block the save with a "valid number" message for a field the
  // user never touched.
  for (const [field, label] of [
    ["earned", "Earned credits"],
    ["absenceWithPay", "Absence with pay"],
    ["absenceWithoutPay", "Absence without pay"],
  ]) {
    const message = amountError(draft[field], label);
    if (message) errors[field] = message;
  }

  for (const { key, label } of PARTICULARS_FIELDS) {
    const message = amountError(draft[key], `${label} days`);
    if (message) errors[key] = message;
  }

  if (!/^\d{4}-\d{2}$/.test(draft.period)) errors.period = "Select a valid period.";
  if (draft.effectiveDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.effectiveDate)) {
    errors.effectiveDate = "Enter a valid date taken.";
  }

  return errors;
}

// =========================================================================
// NEW ROW (inline creation)
//
// The new row is a draft only: nothing is written until Save. Both leave
// types can be filled in the same row, and the balances stay read-only -
// they are projected from the backend summary and recalculated by the
// server when the entry is saved.
// =========================================================================

const currentMonth = () => new Date().toISOString().slice(0, 7);

function emptyNewDraft(period) {
  const month = /^\d{4}-\d{2}$/.test(period || "") ? period : currentMonth();
  return {
    period: month,
    dateTaken: `${month}-01`,
    reference: "",
    vlFlDays: "",
    slDays: "",
    splDays: "",
    wlDays: "",
    othersDays: "",
    vlEarned: "",
    vlAbsWithPay: "",
    vlAbsWithoutPay: "",
    slEarned: "",
    slAbsWithPay: "",
    slAbsWithoutPay: "",
  };
}

function draftNumber(draft, field) {
  return draft[field] === "" ? 0 : Number(draft[field]);
}

// One ledger line per leave type that has a value. Absences make the line a
// deduction; credits alone are an adjustment, which the backend requires a
// reason for.
function newRowLines(draft) {
  const lines = [];
  for (const prefix of ["vl", "sl"]) {
    const earned = draftNumber(draft, `${prefix}Earned`);
    const absenceWithPay = draftNumber(draft, `${prefix}AbsWithPay`);
    const absenceWithoutPay = draftNumber(draft, `${prefix}AbsWithoutPay`);
    const touched = [earned, absenceWithPay, absenceWithoutPay].some(
      (value) => Number.isFinite(value) && value !== 0
    );
    if (!touched) continue;
    lines.push({
      leaveType: prefix.toUpperCase(),
      earned: Number.isFinite(earned) ? earned : 0,
      absenceWithPay: Number.isFinite(absenceWithPay) ? absenceWithPay : 0,
      absenceWithoutPay: Number.isFinite(absenceWithoutPay) ? absenceWithoutPay : 0,
      transactionType:
        absenceWithPay + absenceWithoutPay > 0 ? "LEAVE_DEDUCTION" : "ADJUSTMENT",
    });
  }
  return lines;
}

function validateNewDraft(draft) {
  const errors = {};
  if (!/^\d{4}-\d{2}$/.test(draft.period)) errors.period = "Select a valid period.";
  // The new row has no particulars text field - it is derived from the day
  // counts below - so only the period and the entered values are required.
  if (draft.dateTaken && !/^\d{4}-\d{2}-\d{2}$/.test(draft.dateTaken)) {
    errors.dateTaken = "Enter a valid date taken.";
  }

  for (const [field, label] of [
    ["vlEarned", "VL earned"],
    ["vlAbsWithPay", "VL absence with pay"],
    ["vlAbsWithoutPay", "VL absence without pay"],
    ["slEarned", "SL earned"],
    ["slAbsWithPay", "SL absence with pay"],
    ["slAbsWithoutPay", "SL absence without pay"],
  ]) {
    const message = amountError(draft[field], label);
    if (message) errors[field] = message;
  }

  for (const { key, label } of PARTICULARS_FIELDS) {
    const message = amountError(draft[key], `${label} days`);
    if (message) errors[key] = message;
  }

  if (newRowLines(draft).length === 0) {
    errors.values = "Enter earned credits or absence days.";
  }

  return errors;
}

// The Period column is a month of the year being viewed, so it is a month-word
// picker rather than the native month input (which always renders a year too).
function monthYearOf(period) {
  return /^\d{4}/.test(period || "") ? period.slice(0, 4) : String(new Date().getFullYear());
}

function MonthSelect({ value, invalid = false, disabled = false, onChange }) {
  const month = /^\d{4}-(\d{2})$/.exec(value || "")?.[1] || "01";
  return (
    <select
      className={
        invalid ? "leave-inline-input leave-inline-input--invalid" : "leave-inline-input"
      }
      value={month}
      disabled={disabled}
      aria-label="Period"
      onChange={(event) => onChange(`${monthYearOf(value)}-${event.target.value}`)}
    >
      {MONTH_NAMES.map((name, index) => {
        const optionValue = String(index + 1).padStart(2, "0");
        return (
          <option key={optionValue} value={optionValue}>
            {name}
          </option>
        );
      })}
    </select>
  );
}

function projectedBalance(summaryValue, earned, absenceWithPay) {
  const base = Number(summaryValue || 0);
  const credits = earned === "" ? 0 : Number(earned);
  const used = absenceWithPay === "" ? 0 : Number(absenceWithPay);
  if (!Number.isFinite(credits) || !Number.isFinite(used)) return base;
  return Number((base + credits - used).toFixed(3));
}

function NewLedgerRow({
  rowRef,
  draft,
  errors,
  saving,
  writeRestricted,
  summary,
  onChange,
  onPeriodChange,
  onSave,
  onCancel,
}) {
  const projectedVl = projectedBalance(summary?.vl, draft.vlEarned, draft.vlAbsWithPay);
  const projectedSl = projectedBalance(summary?.sl, draft.slEarned, draft.slAbsWithPay);

  const particularsCell = ({ key, label }) => (
    <td key={key} className="leave-num leave-particulars-count">
      <div className="leave-inline-cell">
        <input
          type="number"
          step="0.001"
          min="0"
          inputMode="decimal"
          placeholder="0"
          className={
            errors[key]
              ? "leave-inline-input leave-inline-input--invalid"
              : "leave-inline-input"
          }
          value={draft[key]}
          disabled={saving}
          aria-label={`${label} days`}
          onChange={(event) => onChange(key, event.target.value)}
        />
        {errors[key] && <small className="leave-inline-error">{errors[key]}</small>}
      </div>
    </td>
  );

  const numberCell = (field, label) => (
    <td className="leave-num">
      <div className="leave-inline-cell">
        <input
          type="number"
          step="0.001"
          min="0"
          inputMode="decimal"
          placeholder="0"
          className={
            errors[field]
              ? "leave-inline-input leave-inline-input--invalid"
              : "leave-inline-input"
          }
          value={draft[field]}
          disabled={saving}
          aria-label={label}
          onChange={(event) => onChange(field, event.target.value)}
        />
        {errors[field] && <small className="leave-inline-error">{errors[field]}</small>}
      </div>
    </td>
  );

  return (
    <tr ref={rowRef} className="service-record-editing leave-new-row">
        <td className="leave-period">
          <div className="leave-inline-cell">
            <MonthSelect
              value={draft.period}
              invalid={Boolean(errors.period)}
              disabled={saving}
              onChange={onPeriodChange}
            />
            {errors.period && <small className="leave-inline-error">{errors.period}</small>}
          </div>
        </td>

        {PARTICULARS_FIELDS.map(particularsCell)}

        {numberCell("vlEarned", "VL earned")}
        {numberCell("vlAbsWithPay", "VL absence with pay")}
        <td
          className="leave-num leave-balance leave-balance--vl"
          title="Projected balance — recalculated by the server when saved"
        >
          {projectedVl.toFixed(3)}
        </td>
        {numberCell("vlAbsWithoutPay", "VL absence without pay")}

        {numberCell("slEarned", "SL earned")}
        {numberCell("slAbsWithPay", "SL absence with pay")}
        <td
          className="leave-num leave-balance leave-balance--sl"
          title="Projected balance — recalculated by the server when saved"
        >
          {projectedSl.toFixed(3)}
        </td>
        {numberCell("slAbsWithoutPay", "SL absence without pay")}

        <td className="leave-date leave-date-action">
          <div className="leave-inline-cell">
            <input
              type="text"
              className="leave-inline-input"
              value={draft.reference}
              disabled={saving}
              aria-label="Application for Leave / Remarks"
              placeholder="Enter leave application remarks..."
              maxLength={120}
              onChange={(event) => onChange("reference", event.target.value)}
            />
          </div>
        </td>

        <td className="service-record-actions leave-actions">
          <div className="service-record-edit-actions">
            <button
              type="button"
              className={`service-action-save${writeRestricted ? " suspension-action-disabled" : ""}`}
              onClick={onSave}
              disabled={saving || writeRestricted}
              title={writeRestricted
                ? "Action unavailable: This employee is currently under suspension."
                : "Save new entry"}
              aria-label="Save new entry"
            >
              {saving ? <Loader2 size={16} className="spinner" /> : <Check size={16} />}
            </button>
            <button
              type="button"
              className="service-action-cancel"
              onClick={onCancel}
              disabled={saving}
              title="Cancel new entry"
              aria-label="Cancel new entry"
            >
              <X size={16} />
            </button>
          </div>
        </td>
      </tr>
  );
}

export default function LeaveLedgerTable({
  records,
  summary = {},
  newRowRequest = 0,
  defaultPeriod,
  onCreate,
  onRowAction,
  onSaveEdit,
  onDeleteEntry,
  onBalancesChange,
  readOnly = false,
  suspensionRestricted = false,
}) {
  const writeRestricted = readOnly || suspensionRestricted;
  const [contextMenu, setContextMenu] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editLineType, setEditLineType] = useState(null);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [newDraft, setNewDraft] = useState(null);
  const [newErrors, setNewErrors] = useState({});
  const [savingNew, setSavingNew] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef(null);
  const newRowRef = useRef(null);
  const handledRequest = useRef(newRowRequest);

  // The table behaves like a live spreadsheet: an open draft is merged onto
  // its saved record, the PARTICULARS counts feed the matching absences and
  // every balance is re-derived from the preceding row's balance.
  const startBalances = useMemo(() => ledgerStartBalances(records), [records]);
  const displayRecords = useMemo(() => {
    if (!draft || editingId === null) return projectLedger(records, startBalances);
    const prefix = editLineType === "SL" ? "sl" : "vl";
    const merged = records.map((record) =>
      record.id !== editingId
        ? record
        : {
            ...record,
            [`${prefix}Earned`]: draft.earned,
            [`${prefix}AbsWithPay`]: draft.absenceWithPay,
            [`${prefix}AbsWithoutPay`]: draft.absenceWithoutPay,
            ...Object.fromEntries(
              PARTICULARS_FIELDS.map(({ key }) => [key, draft[key]])
            ),
          }
    );
    return projectLedger(merged, startBalances);
  }, [records, startBalances, draft, editingId, editLineType]);
  const lastBalance = displayRecords.length
    ? displayRecords[displayRecords.length - 1]
    : null;
  // A new row is projected from the balance the table currently shows.
  const runningSummary = lastBalance
    ? { vl: lastBalance.vlBalance, sl: lastBalance.slBalance }
    : summary;

  // The summary cards above the table (and any other balance surface) follow
  // the same live projection, so they never disagree with the row on screen.
  const liveVl = lastBalance ? lastBalance.vlBalance : toNum(summary?.vl);
  const liveSl = lastBalance ? lastBalance.slBalance : toNum(summary?.sl);
  useEffect(() => {
    onBalancesChange?.({ vl: liveVl, sl: liveSl });
  }, [onBalancesChange, liveVl, liveSl]);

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

  // The Add button in the tab header asks this table to open a blank row.
  useEffect(() => {
    if (!newRowRequest || newRowRequest === handledRequest.current) return;
    handledRequest.current = newRowRequest;
    if (writeRestricted) return;
    if (editingId || newDraft) {
      showError("Save or cancel the row you are editing first.", { key: "leave" });
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the inline row requested by the Add button
    setNewDraft(emptyNewDraft(defaultPeriod));
    setNewErrors({});
  }, [newRowRequest, editingId, newDraft, defaultPeriod, writeRestricted]);

  useEffect(() => {
    if (!suspensionRestricted) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close write flows when suspension becomes active
    setEditingId(null);
    setEditLineType(null);
    setDraft(null);
    setErrors({});
    setNewDraft(null);
    setNewErrors({});
    setContextMenu(null);
    setDeleteTarget(null);
    setDeleteReason("");
    setDeleteError("");
  }, [suspensionRestricted]);

  // The draft is the last row, so a long ledger would hide it below the fold.
  useEffect(() => {
    if (newDraft && newRowRef.current) {
      newRowRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [newDraft]);

  const openMenu = (e, record) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 200;
    let x = rect.right + 4;
    let y = rect.top;
    if (x + menuWidth > window.innerWidth) x = Math.max(8, rect.left - menuWidth - 4);
    if (y + menuHeight > window.innerHeight) y = Math.max(8, window.innerHeight - menuHeight - 8);
    setContextMenu({ record, x, y });
  };

  const startEdit = (record) => {
    if (writeRestricted) return;
    if (newDraft) {
      showError("Save or cancel the new row first.", { key: "leave" });
      return;
    }
    setContextMenu(null);
    const lineType = record.leaveType || record.transactions?.[0]?.leaveType || "VL";
    setEditingId(record.id);
    setEditLineType(lineType);
    setDraft(draftFrom(record, lineType));
    setErrors({});
    setSaving(false);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditLineType(null);
    setDraft(null);
    setErrors({});
    setSaving(false);
  };

  const updateField = (field, value) => {
    setDraft((previous) => {
      const next = { ...previous, [field]: value };
      // The PARTICULARS count is the single source of truth for the matching
      // absence: typing VL/FL fills the Vacation Leave absence (and SL the
      // Sick Leave one), and editing that absence keeps the count in step so
      // the same deduction is never entered twice. A count for the other leave
      // type only previews on that column until the row is saved.
      const linkedKey = PARTICULAR_KEY[editLineType || "VL"];
      if (field === linkedKey) {
        next.absenceWithPay = value;
      } else if (field === "absenceWithPay" && previous[linkedKey] !== "") {
        next[linkedKey] = value;
      }
      return next;
    });
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  // Period and date taken describe the same month, so whichever the user
  // changes, the saved row (which derives its period from the date) agrees.
  const updateEditPeriod = (value) => {
    setDraft((previous) => ({
      ...previous,
      period: value,
      effectiveDate: /^\d{4}-\d{2}$/.test(value)
        ? `${value}-${previous.effectiveDate.slice(8, 10) || "01"}`
        : previous.effectiveDate,
    }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next.period;
      delete next.effectiveDate;
      return next;
    });
  };

  const changeLine = (record, lineType) => {
    setEditLineType(lineType);
    setDraft((previous) => ({
      ...draftFrom(record, lineType),
      reason: previous.reason,
    }));
    setErrors({});
  };

  const handleSave = async (record) => {
    if (writeRestricted) return;
    if (saving || !draft) return;
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const activeType = editLineType || record.leaveType || "VL";
    // `record` is the projected display row, whose absences already carry the
    // PARTICULARS mapping. The extra line is only needed when its SAVED absence
    // differs from the mapped one, so compare against the untouched record.
    const savedRecord = records.find((row) => row.id === record.id) || record;
    const storedAbsence = (type) => toNum(savedRecord?.[ABSENCE_KEY[type]]);
    // A filled PARTICULARS count is the deduction for its own leave type. An
    // empty one keeps the absence the user typed (active line) or the stored
    // value (the other line of a grouped entry).
    const derivedAbsence = (type) => {
      const days = draft[PARTICULAR_KEY[type]];
      if (days !== null && days !== undefined && days !== "") return toNum(days);
      return type === activeType ? toNum(draft.absenceWithPay) : storedAbsence(type);
    };
    const shared = {
      particulars: draft.particulars.trim(),
      referenceNumber: draft.reference.trim(),
      effectiveDate: draft.effectiveDate || `${draft.period}-01`,
      reason: draft.reason.trim(),
      ...Object.fromEntries(
        PARTICULARS_FIELDS.map(({ key }) => [
          key,
          draft[key] === "" ? null : toNum(draft[key]),
        ])
      ),
    };
    const activePayload = {
      ...shared,
      leaveType: activeType,
      ledgerId: lineId(savedRecord, activeType),
      earned: toNum(draft.earned),
      absenceWithPay: derivedAbsence(activeType),
      absenceWithoutPay: toNum(draft.absenceWithoutPay),
    };
    // A grouped row shares one PARTICULARS block, so a count typed for the
    // other leave type must be written to that line as well. Otherwise the
    // stored absence (and the server balance) would disagree with the preview,
    // and the deduction would look doubled on the next load.
    const extraPayloads = (savedRecord.transactions || [])
      .filter((line) => line.leaveType !== activeType)
      .filter((line) => derivedAbsence(line.leaveType) !== storedAbsence(line.leaveType))
      .map((line) => ({
        ...shared,
        leaveType: line.leaveType,
        ledgerId: line.leaveLedgerId,
        earned: toNum(line.leaveType === "VL" ? savedRecord.vlEarned : savedRecord.slEarned),
        absenceWithPay: derivedAbsence(line.leaveType),
        absenceWithoutPay: toNum(
          line.leaveType === "VL" ? savedRecord.vlAbsWithoutPay : savedRecord.slAbsWithoutPay
        ),
      }));

    setSaving(true);
    try {
      await onSaveEdit?.(
        record.id,
        extraPayloads.length ? [activePayload, ...extraPayloads] : activePayload
      );
      cancelEdit();
    } catch (err) {
      showError(err?.message || "Failed to save the leave ledger entry.", {
        key: "leave",
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelNewRow = () => {
    if (savingNew) return;
    setNewDraft(null);
    setNewErrors({});
  };

  const openDelete = (record) => {
    if (writeRestricted) return;
    setContextMenu(null);
    setDeleteTarget(record);
    setDeleteReason("");
    setDeleteError("");
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteReason("");
    setDeleteError("");
  };

  // Deletes the whole row (both lines of a grouped VL+SL entry). The server
  // voids it instead of erasing the transaction, so the balances drop it while
  // the reason and old values stay in the change history.
  const handleDelete = async () => {
    if (writeRestricted) return;
    if (!deleteTarget || deleting) return;
    const reason = deleteReason.trim();
    if (reason.length < 5) {
      setDeleteError("Enter a reason of at least 5 characters.");
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      await onDeleteEntry?.(deleteTarget.id, { reason });
      setDeleteTarget(null);
      setDeleteReason("");
    } catch (err) {
      setDeleteError(err?.message || "Failed to delete the leave ledger entry.");
    } finally {
      setDeleting(false);
    }
  };

  const updateNewField = (field, value) => {
    setNewDraft((previous) => {
      const next = { ...previous, [field]: value };
      // A new row follows the same mapping as an edited one: VL/FL fills the VL
      // absence and SL the SL absence, without entering the days twice.
      if (field === "vlFlDays") next.vlAbsWithPay = value;
      if (field === "slDays") next.slAbsWithPay = value;
      if (field === "vlAbsWithPay" && previous.vlFlDays !== "") {
        next.vlFlDays = value;
      }
      if (field === "slAbsWithPay" && previous.slDays !== "") {
        next.slDays = value;
      }
      return next;
    });
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      // "Enter earned credits or absence days" stops applying as soon as a
      // leave amount is typed.
      if (
        ["vlEarned", "vlAbsWithPay", "vlAbsWithoutPay", "slEarned", "slAbsWithPay", "slAbsWithoutPay"].includes(field)
      ) {
        delete next.values;
      }
      return next;
    });
  };

  // The period and the date taken always describe the same month, so the
  // saved row (which derives its period from the date) never disagrees.
  const updateNewPeriod = (value) => {
    setNewDraft((previous) => ({
      ...previous,
      period: value,
      dateTaken: /^\d{4}-\d{2}$/.test(value)
        ? `${value}-${previous.dateTaken.slice(8, 10) || "01"}`
        : previous.dateTaken,
    }));
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next.period;
      delete next.dateTaken;
      return next;
    });
  };

  const handleSaveNew = async () => {
    if (writeRestricted) return;
    if (savingNew || !newDraft || !onCreate) return;
    const nextErrors = validateNewDraft(newDraft);
    setNewErrors(nextErrors);
    if (nextErrors.values) showError(nextErrors.values, { key: "leave" });
    if (Object.keys(nextErrors).length > 0) return;

    setSavingNew(true);
    try {
      // The table no longer has a description cell, so the PARTICULARS block
      // itself describes the entry.
      const particulars =
        PARTICULARS_FIELDS
          .filter(({ key }) => newDraft[key] !== "" && Number(newDraft[key]) !== 0)
          .map(({ key, label }) => `${label} ${Number(newDraft[key]).toFixed(3)}`)
          .join(", ") || "Leave ledger entry";
      await onCreate({
        effectiveDate: newDraft.dateTaken || `${newDraft.period}-01`,
        particulars,
        referenceNumber: newDraft.reference.trim(),
        // The row has no separate reason field; the server requires one for
        // credit-only (adjustment) lines, so the particulars explain it.
        reason: particulars,
        lines: newRowLines(newDraft),
        ...Object.fromEntries(
          PARTICULARS_FIELDS.map(({ key }) => [
            key,
            newDraft[key] === "" ? null : toNum(newDraft[key]),
          ])
        ),
      });
      setNewDraft(null);
      setNewErrors({});
    } catch (err) {
      // Keep the row and everything typed into it so the user can retry.
      showError(err?.message || "Failed to save the leave ledger entry.", {
        key: "leave",
      });
    } finally {
      setSavingNew(false);
    }
  };

  const numberCell = (record, field, leaveType, display) => {
    const editing = editingId === record.id && editLineType === leaveType;
    if (!editing) return <td className="leave-num">{display}</td>;
    return (
      <td className="leave-num">
        <div className="leave-inline-cell">
          <input
            type="number"
            step="0.001"
            min="0"
            className={
              errors[field]
                ? "leave-inline-input leave-inline-input--invalid"
                : "leave-inline-input"
            }
            value={draft[field]}
            disabled={saving}
            aria-label={`${leaveType} ${field}`}
            onChange={(event) => updateField(field, event.target.value)}
          />
          {errors[field] && (
            <small className="leave-inline-error">{errors[field]}</small>
          )}
        </div>
      </td>
    );
  };

  return (
    <div className="service-table-wrapper leave-ledger-wrapper">
      <table className="service-table leave-ledger">
        <colgroup>
          <col className="leave-col-period" />
          <col className="leave-col-part-vlfl" />
          <col className="leave-col-part-sl" />
          <col className="leave-col-part-spl" />
          <col className="leave-col-part-wl" />
          <col className="leave-col-part-others" />
          <col className="leave-col-vl-earned" />
          <col className="leave-col-vl-abs-w-pay" />
          <col className="leave-col-vl-balance" />
          <col className="leave-col-vl-abs-w-o-pay" />
          <col className="leave-col-sl-earned" />
          <col className="leave-col-sl-abs-w-pay" />
          <col className="leave-col-sl-balance" />
          <col className="leave-col-sl-abs-w-o-pay" />
          <col className="leave-col-date-action" />
          <col className="leave-col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>Period</th>
            <th colSpan={5} className="leave-colgroup">Particulars</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--vl">Vacation Leave (VL)</th>
            <th colSpan={4} className="leave-colgroup leave-colgroup--sl">Sick Leave (SL)</th>
            <th className="leave-colgroup leave-colgroup--da">Date &amp; Action</th>
            <th rowSpan={2} className="service-actions-header"></th>
          </tr>
          <tr>
            {PARTICULARS_FIELDS.map(({ key, label }) => (
              <th key={key} className="leave-sub leave-particulars-head">{label}</th>
            ))}
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--vl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub">Earned</th>
            <th className="leave-sub">Abs Und w/ Pay</th>
            <th className="leave-sub leave-balance leave-balance--sl">Balance</th>
            <th className="leave-sub">Abs Und w/o Pay</th>
            <th className="leave-sub leave-date-action">
              Application for Leave / Remarks
            </th>
          </tr>
        </thead>
        <tbody>
          {displayRecords.map((record) => {
            const isEditing = editingId === record.id;
            const isGrouped = (record.transactions || []).length > 1;

            return (
              <Fragment key={record.id}>
                <tr
                  className={isEditing ? "service-record-editing" : undefined}
                >
                  <td className="leave-period">
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        <MonthSelect
                          value={draft.period}
                          invalid={Boolean(errors.period)}
                          disabled={saving}
                          onChange={updateEditPeriod}
                        />
                        {errors.period && (
                          <small className="leave-inline-error">{errors.period}</small>
                        )}
                      </div>
                    ) : (
                      formatMonthName(record.effectiveDate || record.period)
                    )}
                  </td>
                  {PARTICULARS_FIELDS.map(({ key, label }) => (
                    <td key={key} className="leave-num leave-particulars-count">
                      {isEditing ? (
                        <div className="leave-inline-cell">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            inputMode="decimal"
                            className={
                              errors[key]
                                ? "leave-inline-input leave-inline-input--invalid"
                                : "leave-inline-input"
                            }
                            value={draft[key]}
                            disabled={saving}
                            aria-label={`${label} days`}
                            onChange={(event) => updateField(key, event.target.value)}
                          />
                          {errors[key] && (
                            <small className="leave-inline-error">{errors[key]}</small>
                          )}
                        </div>
                      ) : record[key] === null || record[key] === undefined ? (
                        ""
                      ) : (
                        Number(record[key]).toFixed(3)
                      )}
                    </td>
                  ))}

                  {numberCell(
                    record,
                    "earned",
                    "VL",
                    Number(record.vlEarned || 0).toFixed(3)
                  )}
                  {numberCell(
                    record,
                    "absenceWithPay",
                    "VL",
                    Number(record.vlAbsWithPay || 0).toFixed(3)
                  )}
                  <td className="leave-num leave-balance leave-balance--vl">
                    {Number(record.vlBalance || 0).toFixed(3)}
                  </td>
                  {numberCell(
                    record,
                    "absenceWithoutPay",
                    "VL",
                    Number(record.vlAbsWithoutPay || 0).toFixed(3)
                  )}

                  {numberCell(
                    record,
                    "earned",
                    "SL",
                    Number(record.slEarned || 0).toFixed(3)
                  )}
                  {numberCell(
                    record,
                    "absenceWithPay",
                    "SL",
                    Number(record.slAbsWithPay || 0).toFixed(3)
                  )}
                  <td className="leave-num leave-balance leave-balance--sl">
                    {Number(record.slBalance || 0).toFixed(3)}
                  </td>
                  {numberCell(
                    record,
                    "absenceWithoutPay",
                    "SL",
                    Number(record.slAbsWithoutPay || 0).toFixed(3)
                  )}

                  <td className="leave-date leave-date-action">
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        <input
                          type="text"
                          className="leave-inline-input"
                          value={draft.reference}
                          disabled={saving}
                          aria-label="Application for Leave / Remarks"
                          placeholder="Enter leave application remarks..."
                          maxLength={120}
                          onChange={(event) => updateField("reference", event.target.value)}
                        />
                      </div>
                    ) : (
                      <>
                        <span className="leave-date-action__date">
                          {record.effectiveDate ? formatDisplayDate(record.effectiveDate) : ""}
                        </span>
                        <span className="leave-date-action__ref">
                          {record.reference || ""}
                        </span>
                      </>
                    )}
                  </td>

                  <td className="service-record-actions leave-actions">
                    {isEditing ? (
                      <div className="service-record-edit-actions">
                        <button
                          type="button"
                          className="service-action-save"
                          onClick={() => handleSave(record)}
                          disabled={saving || writeRestricted}
                          title={suspensionRestricted
                            ? "Action unavailable: This employee is currently under suspension."
                            : "Save changes"}
                          aria-label="Save changes"
                        >
                          {saving ? <Loader2 size={16} className="spinner" /> : <Check size={16} />}
                        </button>
                        <button
                          type="button"
                          className="service-action-cancel"
                          onClick={cancelEdit}
                          disabled={saving}
                          title="Cancel editing"
                          aria-label="Cancel editing"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    ) : (
                      <div className="service-row-actions">
                        <button
                          type="button"
                          className="service-action-menu"
                          onClick={(event) => openMenu(event, record)}
                          title="Record actions"
                          aria-label="Record actions"
                          aria-haspopup="menu"
                          aria-expanded={Boolean(contextMenu && contextMenu.record === record)}
                        >
                          <Ellipsis size={16} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>

                {isEditing && (
                  <tr className="leave-inline-edit-details">
                    <td colSpan={16}>
                      <div className="leave-inline-details">
                        {isGrouped && (
                          <label className="leave-inline-field">
                            <span>Leave line</span>
                            <select
                              value={editLineType}
                              disabled={saving}
                              onChange={(event) => changeLine(record, event.target.value)}
                            >
                              {(record.transactions || []).map((line) => (
                                <option key={line.leaveLedgerId} value={line.leaveType}>
                                  {line.leaveType === "VL" ? "Vacation Leave" : "Sick Leave"}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}

                        <label className="leave-inline-field leave-inline-field--reason">
                          <span>Reason for this change</span>
                          <AutoGrowTextarea
                            rows={2}
                            value={draft.reason}
                            disabled={saving}
                            placeholder="e.g. Wrong number of days entered"
                            className={
                              errors.reason
                                ? "leave-inline-input leave-inline-input--invalid"
                                : "leave-inline-input"
                            }
                            onChange={(event) => updateField("reason", event.target.value)}
                          />
                          {errors.reason && (
                            <small className="leave-inline-error">{errors.reason}</small>
                          )}
                        </label>

                        <p className="leave-inline-note">
                          Previous values are kept in the change history. Save or cancel before
                          editing another row.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}

          {newDraft && (
            <NewLedgerRow
              rowRef={newRowRef}
              draft={newDraft}
              errors={newErrors}
              saving={savingNew}
              writeRestricted={writeRestricted}
              summary={runningSummary}
              onChange={updateNewField}
              onPeriodChange={updateNewPeriod}
              onSave={handleSaveNew}
              onCancel={cancelNewRow}
            />
          )}

          {!newDraft && records.length === 0 && (
            <tr>
              <td colSpan={16} className="leave-empty">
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
          <button
            type="button"
            disabled={
              writeRestricted ||
              contextMenu.record.transactionType === "ACCRUAL" ||
              Boolean(editingId) ||
              Boolean(newDraft)
            }
            title={
              suspensionRestricted
                ? "Action unavailable: This employee is currently under suspension."
                : newDraft
                ? "Save or cancel the new row first"
                : editingId
                  ? "Save or cancel the current edit first"
                  : contextMenu.record.transactionType === "ACCRUAL"
                    ? "Monthly accruals cannot be edited. Post an adjustment instead."
                    : undefined
            }
            onClick={() => startEdit(contextMenu.record)}
          >
            <span className="context-menu-icon"><Pencil size={15} /></span>
            <span>Edit Record</span>
          </button>
          <div className="context-menu-divider" />
          <button type="button" onClick={() => { onRowAction("history", contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><History size={15} /></span>
            <span>View Change History</span>
          </button>
          <div className="context-menu-divider" />
          <button
            type="button"
            className="context-delete"
            disabled={writeRestricted || Boolean(editingId) || Boolean(newDraft)}
            title={
              suspensionRestricted
                ? "Action unavailable: This employee is currently under suspension."
                : readOnly
                ? "This ledger is read-only"
                : newDraft
                  ? "Save or cancel the new row first"
                  : editingId
                    ? "Save or cancel the current edit first"
                    : "Remove this entry from the ledger"
            }
            onClick={() => openDelete(contextMenu.record)}
          >
            <span className="context-menu-icon"><Trash2 size={15} /></span>
            <span>Delete Entry</span>
          </button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget) && !writeRestricted}
        title="Delete this leave ledger entry?"
        message={
          deleteTarget
            ? `${formatMonthName(deleteTarget.effectiveDate || deleteTarget.period)}${
                deleteTarget.particulars ? ` — ${deleteTarget.particulars}` : ""
              }. It is removed from the ledger and no longer counts toward the VL/SL balance; its values stay in the audit trail with the reason below.`
            : ""
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        icon={Trash2}
        danger
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={closeDelete}
      >
        <label className="confirm-field">
          <span>
            Reason for deleting <em>(required)</em>
          </span>
          <AutoGrowTextarea
            className="confirm-textarea"
            rows={3}
            maxLength={255}
            placeholder="e.g. Duplicate entry, encoded by mistake"
            value={deleteReason}
            onChange={(event) => {
              setDeleteReason(event.target.value);
              if (deleteError) setDeleteError("");
            }}
            autoFocus
          />
        </label>
        {deleteError && <small className="leave-inline-error">{deleteError}</small>}
      </ConfirmDialog>
    </div>
  );
}
