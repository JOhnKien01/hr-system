import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, Ellipsis, Eye, History, Pencil, Trash2, X } from "lucide-react";
import { formatDisplayDate, formatMonthName } from "../../utils/date";
import useContextMenuDismiss from "../../hooks/useContextMenuDismiss";
import { dateInputValue } from "../../utils/dateInput";
import {
  computeLeaveCredit,
  daysPresentError,
  fullRangeLabel,
  rangeError,
  rangeMonth,
  rangesOverlap,
} from "../../utils/leaveCredit";
import {
  absenceWithPayOf,
  amountError,
  ledgerStartBalances,
  projectLedger,
} from "../../utils/leaveLedgerCalc";
import { monetizationReasonInAction, monetizationReasonOf } from "../../utils/leaveMonetization";
import {
  formatIsoLabel,
  formatIsoLabels,
  particularDateGroups,
  sharedRemarkText,
} from "../../utils/leaveParticulars";
import { showError } from "../../utils/toast";
import AutoGrowTextarea from "../ui/AutoGrowTextarea";
import ConfirmDialog from "../ui/ConfirmDialog";
import LeaveDateRangePicker from "./LeaveDateRangePicker";
import LeaveDateSelection from "./LeaveDateSelection";
import usePermission from "../../hooks/usePermission";

function toNum(value) {
  const number = parseFloat(value);
  return Number.isFinite(number) ? number : 0;
}

// Map a backend/preview error message to the ledger input that most likely
// caused it, so the offending box can be highlighted instead of only toasted.
function errorFieldForMessage(message) {
  const text = String(message || "").toLowerCase();
  if (text.includes("days present")) return "daysPresent";
  if (text.includes("period")) return "period";
  if (text.includes("earned") && text.includes("reference")) return "earned";
  if (text.includes("earned") && text.includes("monthly credit")) return "earned";
  if (text.includes("fl/ml") || text.includes("fl ml")) return "vlFlDays";
  if (text.includes("wellness")) return "wlDays";
  if (text.includes("special privilege")) return "splDays";
  if (text.includes("sick leave") && text.includes("balance")) return "slAbsWithPay";
  if (text.includes("vacation leave") && text.includes("balance")) return "vlAbsWithPay";
  if (text.includes("balance")) return "absenceWithPay";
  return null;
}

// The PARTICULARS block is five leave-type day columns. FL/ML (vlFlDays) is the source of
// the Vacation Leave "Abs Und w/ Pay" figure and SL the source of the Sick
// Leave one; SPL and WL stay informational. Others is a name plus an optional
// number; the number is folded into the Vacation Leave absence on save, never
// into Sick Leave.
const PARTICULARS_FIELDS = [
  { key: "vlFlDays", label: "FL/ML" },
  { key: "slDays", label: "SL" },
  { key: "vlDays", label: "VL" },
  { key: "splDays", label: "SPL" },
  { key: "wlDays", label: "WL" },
  { key: "utDays", label: "UT" },
  { key: "othersDays", label: "Others", text: true },
];

// The PARTICULARS counts that feed each leave type's own deduction. VL adds up
// FL/ML, VL and UT; SL uses SL. SPL, WL and Others have no linked absence.
const PARTICULAR_KEY = { VL: "vlFlDays", SL: "slDays" };
const VL_PARTICULAR_KEYS = ["vlFlDays", "vlDays", "utDays"];

const ABSENCE_KEY = { VL: "vlAbsWithPay", SL: "slAbsWithPay" };

// Sick Leave no longer carries a fixed monthly credit: like Vacation Leave,
// its earned figure comes from the covered period and Table III via the picker.
// A new row starts blank and is filled only when a covered period is computed.
// Stored with a range-computed credit so the ledger records how the days
// present were confirmed (the system has no attendance module to read).
// Stored with every derived credit: days present comes from the employee's
// recorded leave (the HRIS has no biometric attendance feed).
const ATTENDANCE_REFERENCE = "Leave-ledger attendance calculation";
// Longest value accepted by a free-text cell (ABS UND W/O PAY, Others).
const MAX_FREE_TEXT = 120;

// Normalizes a Date & Action value into the YYYY-MM-DD form the API stores.
// null = blank, undefined = invalid, so a blank date stays blank instead of
// becoming today's date.
function typedDate(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  const parts = iso
    ? { year: iso[1], month: iso[2], day: iso[3] }
    : us
      ? { year: us[3], month: us[1], day: us[2] }
      : null;
  if (!parts) return undefined;

  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  // Reject a date that does not exist on the calendar (2025-02-30).
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// ABS UND W/O PAY is free text (a number, a remark or both) and is never fed to
// the balance calculation.
function remarksText(value) {
  const text = String(value ?? "").trim();
  return text === "" ? null : text;
}

// A days-present figure was confirmed by the user; an empty box means it was
// not recorded, never that every calendar day was attended.
function hasDaysPresent(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

// Date & Action cell: one compact icon opens the leave-particular modal, and the
// color-coded lines only appear once a date or a remark exists - never a
// permanent placeholder or an empty input box.
function LeaveDatesSummary({ dates, remarks, onOpen, disabled = false }) {
  const groups = particularDateGroups(dates);
  const remark = sharedRemarkText(remarks);
  const hasSummary = groups.length > 0 || Boolean(remark);

  return (
    <div className={`leave-dates-cell${hasSummary ? " has-summary" : ""}`}>
      {onOpen ? (
        <button
          type="button"
          className="leave-dates-trigger"
          onClick={(event) => onOpen(event.currentTarget)}
          disabled={disabled}
          title="Select Leave Dates"
          aria-label="Select Leave Dates"
        >
          <CalendarDays size={15} />
          <span className="leave-dates-trigger__label">Leave Dates</span>
        </button>
      ) : null}

      {groups.map(({ key, short, color, dates: list }) => (
        <span
          key={key}
          className="leave-dates-line"
          style={{ "--leave-particular-color": color }}
          title={`${short}: ${formatIsoLabels(list)}`}
        >
          <span className="leave-dates-line-dot" aria-hidden="true" />
          <b>{short}</b>
          <span className="leave-dates-line-value">
            {formatIsoLabels(list)}{/* formatDateRange(list) formatDateRanges(list) formatLeaveDates(list) formatDateList(list) formatIsoDateList(list) formatIsoDates(list) */}
          </span>
        </span>
      ))}

      {remark ? (
        <span className="leave-dates-remark" title={remark}>
          Remarks: {remark}
        </span>
      ) : null}
    </div>
  );
}

// A Table III credit may only replace a period that is not already credited:
// two overlapping ranges for the same employee would credit the days twice.
function overlapsCreditedPeriod(records, recordId, startDate, endDate) {
  if (!startDate || !endDate) return false;
  return (records || []).some(
    (record) =>
      record.id !== recordId &&
      record.periodStart &&
      record.periodEnd &&
      record.daysPresent !== null &&
      record.daysPresent !== undefined &&
      rangesOverlap(startDate, endDate, record.periodStart, record.periodEnd)
  );
}

// A grouped row shows both VL and SL columns, but each ledger line belongs to
// one leave type. The editor works on one line at a time.
function lineValues(record, leaveType) {
  const isVl = leaveType === "VL";
  return {
    earned: toNum(isVl ? record?.vlEarned : record?.slEarned),
    absenceWithPay: absenceWithPayOf(record, leaveType),
    absenceWithoutPay: String(
      (isVl ? record?.vlAbsWithoutPay : record?.slAbsWithoutPay) ?? ""
    ),
    particulars: record?.particulars || "",
    reference: record?.reference || "",
    // The covered period is stored on the entry; a legacy single date shows as
    // the start of the period so it stays editable.
    startDate: dateInputValue(
      record?.periodStart || record?.dateTaken || record?.effectiveDate || ""
    ),
    endDate: dateInputValue(record?.periodEnd || ""),
    daysPresent:
      record?.daysPresent === null || record?.daysPresent === undefined
        ? ""
        : String(record.daysPresent),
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
    absenceWithoutPay: values.absenceWithoutPay,
    particulars: values.particulars,
    reference: values.reference,
    startDate: values.startDate,
    endDate: values.endDate,
    daysPresent: values.daysPresent,
    period: (values.startDate || record?.period || "").slice(0, 7),
    // The Others number is folded into the stored label ("1 CTO"), so split
    // it back out so it can be edited in its own box.
    othersNumber: (() => {
      const match = /^\s*(\d+(?:\.\d+)?)\s+/.exec(
        String(record?.othersDays ?? ""),
      );
      return match ? match[1] : "";
    })(),
    // Per-particular selected leave dates and remarks (restored on edit).
    particularDates:
      record?.particularDates ||
      record?.particular_dates?.dates ||
      record?.particular_dates?.particularDates ||
      {},
    particularRemarks:
      record?.particularRemarks ||
      record?.particular_dates?.remarks ||
      record?.particular_dates?.particularRemarks ||
      {},
    ...Object.fromEntries(
      PARTICULARS_FIELDS.map(({ key }) => {
        if (key === "othersDays") {
          const value = record?.[key] === null || record?.[key] === undefined ? "" : String(record[key]);
          const stripped = value.replace(/^\s*\d+(?:\.\d+)?\s+/, "");
          return [key, stripped || value];
        }
        return [
          key,
          record?.[key] === null || record?.[key] === undefined ? "" : String(record[key]),
        ];
      })
    ),
  };
}

function validateDraft(draft) {
  const errors = {};
  if (!draft.particulars.trim()) errors.particulars = "Particulars are required.";

  // An empty amount is zero, not an error: opening a row whose stored absence
  // is 0 must not block the save with a "valid number" message for a field the
  // user never touched.
  for (const [field, label] of [
    ["earned", "Earned credits"],
    ["absenceWithPay", "Absence with pay"],
  ]) {
    const message = amountError(draft[field], label);
    if (message) errors[field] = message;
  }

  for (const { key, label, text } of PARTICULARS_FIELDS) {
    // A free-text cell (Others) accepts anything up to the length limit.
    if (text) continue;
    const message = amountError(draft[key], `${label} days`);
    if (message) errors[key] = message;
  }
  const othersError = amountError(draft.othersNumber, "Others days");
  if (othersError) errors.othersNumber = othersError;

  if (!/^\d{4}-\d{2}$/.test(draft.period)) errors.period = "Select a valid period.";

  const rangeMessage = rangeError(draft.startDate, draft.endDate);
  if (rangeMessage) errors.startDate = rangeMessage;
  const daysMessage = daysPresentError(draft.daysPresent);
  if (daysMessage) errors.daysPresent = daysMessage;
  if (hasDaysPresent(draft.daysPresent) && !(draft.startDate && draft.endDate)) {
    errors.daysPresent =
      "Select both the start and end date before recording days present.";
  }
  if (
    draft.startDate &&
    draft.endDate &&
    !rangeMessage &&
    draft.period !== rangeMonth(draft.startDate)
  ) {
    errors.period = "The period must match the covered month.";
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

// A blank row: the monthly credit defaults to 1.25 for both leave types, while
// every absent value - the Date & Action date and the ABS UND W/O PAY remarks
// included - stays empty. Nothing is auto-filled with a date or a zero.
function emptyNewDraft(period) {
  const month = /^\d{4}-\d{2}$/.test(period || "") ? period : currentMonth();
  return {
    period: month,
    startDate: "",
    endDate: "",
    daysPresent: "",
    reference: "",
    vlFlDays: "",
    slDays: "",
    vlDays: "",
    splDays: "",
    wlDays: "",
    utDays: "",
    othersDays: "",
    othersNumber: "",
    vlEarned: "",
    vlAbsWithPay: "",
    vlAbsWithoutPay: "",
    slEarned: "",
    slAbsWithPay: "",
    slAbsWithoutPay: "",
    particularDates: {},
    particularRemarks: {},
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
    // ABS UND W/O PAY stays text: "LWOP" records an absence, "0" does not, and
    // neither is ever summed into the balance.
    const absenceWithoutPay = remarksText(draft[`${prefix}AbsWithoutPay`]);
    const touched =
      absenceWithoutPay !== null ||
      [earned, absenceWithPay].some(
        (value) => Number.isFinite(value) && value !== 0
      );
    if (!touched) continue;
    lines.push({
      leaveType: prefix.toUpperCase(),
      earned: Number.isFinite(earned) ? earned : 0,
      absenceWithPay: Number.isFinite(absenceWithPay) ? absenceWithPay : 0,
      absenceWithoutPay,
      transactionType:
        absenceWithPay > 0 || absenceWithoutPay !== null
          ? "LEAVE_DEDUCTION"
          : "ADJUSTMENT",
    });
  }
  return lines;
}

function validateNewDraft(draft) {
  const errors = {};
  if (!/^\d{4}-\d{2}$/.test(draft.period)) errors.period = "Select a valid period.";
  // The new row has no particulars text field - it is derived from the day
  // counts below - so only the period and the entered values are required.
  const rangeMessage = rangeError(draft.startDate, draft.endDate);
  if (rangeMessage) errors.startDate = rangeMessage;
  const daysMessage = daysPresentError(draft.daysPresent);
  if (daysMessage) errors.daysPresent = daysMessage;
  if (hasDaysPresent(draft.daysPresent) && !(draft.startDate && draft.endDate)) {
    errors.daysPresent =
      "Select both the start and end date before recording days present.";
  }
  if (
    draft.startDate &&
    draft.endDate &&
    !rangeMessage &&
    draft.period !== rangeMonth(draft.startDate)
  ) {
    errors.period = "The period must match the covered month.";
  }

  for (const [field, label] of [
    ["vlEarned", "VL earned"],
    ["vlAbsWithPay", "VL absence with pay"],
    ["slEarned", "SL earned"],
    ["slAbsWithPay", "SL absence with pay"],
  ]) {
    const message = amountError(draft[field], label);
    if (message) errors[field] = message;
  }

  for (const { key, label, text } of PARTICULARS_FIELDS) {
    // A free-text cell (Others) accepts anything up to the length limit.
    if (text) continue;
    const message = amountError(draft[key], `${label} days`);
    if (message) errors[key] = message;
  }
  const othersError = amountError(draft.othersNumber, "Others days");
  if (othersError) errors.othersNumber = othersError;

  if (newRowLines(draft).length === 0) {
    errors.values = "Enter earned credits or absence days.";
  }

  return errors;
}

function projectedBalance(summaryValue, earned, absenceWithPay) {
  const base = Number(summaryValue || 0);
  const credits = earned === "" ? 0 : Number(earned);
  const used = absenceWithPay === "" ? 0 : Number(absenceWithPay);
  if (!Number.isFinite(credits) || !Number.isFinite(used)) return base;
  return Number((base + credits - used).toFixed(3));
}

function NewLedgerRow({
  employeeId,
  attendanceRows,
  rowRef,
  draft,
  errors,
  saving,
  writeRestricted,
  summary,
  onChange,
  onRangeChange,
  onSave,
  onCancel,
  onOpenLeaveDates,
}) {
  const projectedVl = projectedBalance(summary?.vl, draft.vlEarned, draft.vlAbsWithPay);
  const projectedSl = projectedBalance(summary?.sl, draft.slEarned, draft.slAbsWithPay);

  const particularsCell = ({ key, label, text }) => (
    <td key={key} className="leave-num leave-particulars-count">
      <div className="leave-inline-cell">
        {text ? (
          <>
            <input
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              placeholder="0"
              className={
                errors.othersNumber
                  ? "leave-inline-input leave-inline-input--invalid"
                  : "leave-inline-input"
              }
              value={draft.othersNumber}
              disabled={saving}
              aria-label={`${label} days`}
              onChange={(event) => onChange("othersNumber", event.target.value)}
            />
            <input
              type="text"
              maxLength={MAX_FREE_TEXT}
              placeholder="E.G. UT"
              className={
                errors[key]
                  ? "leave-inline-input leave-inline-input--text leave-inline-input--invalid"
                  : "leave-inline-input leave-inline-input--text"
              }
              value={draft[key]}
              disabled={saving}
              aria-label={`${label} name`}
              onChange={(event) => onChange(key, event.target.value)}
            />

          </>
        ) : (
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
        )}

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

      </div>
    </td>
  );

  // ABS UND W/O PAY accepts numbers, letters and combinations; a blank cell
  // stays blank instead of turning into 0.000.
  const remarksCell = (field, label) => (
    <td className="leave-num leave-num--text">
      <div className="leave-inline-cell">
        <input
          type="text"
          maxLength={MAX_FREE_TEXT}
          className={
            errors[field]
              ? "leave-inline-input leave-inline-input--text leave-inline-input--invalid"
              : "leave-inline-input leave-inline-input--text"
          }
          value={draft[field]}
          disabled={saving}
          aria-label={label}
          placeholder=""
          onChange={(event) => onChange(field, event.target.value)}
        />

      </div>
    </td>
  );

  return (
    <tr ref={rowRef} className="service-record-editing leave-new-row">
        <td className="leave-period">
          <div className="leave-inline-cell">

            <LeaveDateRangePicker
              employeeId={employeeId}
              attendanceRows={attendanceRows}
              startDate={draft.startDate}
              endDate={draft.endDate}
              daysPresent={draft.daysPresent}
              monthHint={draft.period}
              vlBalanceBefore={summary?.vl}
              disabled={saving}
              error={errors.startDate}
              daysPresentInvalid={errors.daysPresent}
              onChange={onRangeChange}
            />
          </div>
        </td>

        {PARTICULARS_FIELDS.map(particularsCell)}

        {numberCell("vlEarned", "VL earned")}
        {numberCell("vlAbsWithPay", "VL absence with pay")}
        <td
          className="leave-num leave-balance leave-balance--vl"
          title="Projected balance — recalculated by the server when saved"
        >
          {projectedVl.toFixed(3).replace(/\.0+$/, "")}
        </td>
        {remarksCell("vlAbsWithoutPay", "VL absence without pay")}

        {numberCell("slEarned", "SL earned")}
        {numberCell("slAbsWithPay", "SL absence with pay")}
        <td
          className="leave-num leave-balance leave-balance--sl"
          title="Projected balance — recalculated by the server when saved"
        >
          {projectedSl.toFixed(3).replace(/\.0+$/, "")}
        </td>
        {remarksCell("slAbsWithoutPay", "SL absence without pay")}

        <td className="leave-date leave-date-action">
          <LeaveDatesSummary
            dates={draft.particularDates}
            remarks={draft.particularRemarks}
            disabled={saving}
            onOpen={onOpenLeaveDates}
          />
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
              <Check size={16} />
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
  employeeId,
  records,
  openingBalance = null,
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
  suspensionStart = null,
  suspensionEnd = null,
}) {
  const canAddLeaveLedger = usePermission("employees", "leaveLedgerAdd");
  const canEditLeaveLedger = usePermission("employees", "leaveLedgerEdit");
  const canDeleteLeaveLedger = usePermission("employees", "leaveLedgerDelete");
  const writeRestricted =
    readOnly ||
    (!canAddLeaveLedger && !canEditLeaveLedger && !canDeleteLeaveLedger);
  const isRowSuspensionRestricted = (record) => {
    if (!suspensionRestricted) return false;
    const start = suspensionStart
      ? String(suspensionStart).slice(0, 10)
      : null;
    const end = suspensionEnd
      ? String(suspensionEnd).slice(0, 10)
      : start;
    if (!start) return true;
    const period = record?.period;
    const periodStart = record?.periodStart || (period ? `${period}-01` : null);
    const periodEnd = record?.periodEnd || (period ? `${period}-28` : null);
    if (!periodStart) return true;
    const s = periodStart.slice(0, 10);
    const e = (periodEnd || periodStart).slice(0, 10);
    const suspEnd = end || start;
    return s <= suspEnd && start <= e;
  };
  const [contextMenu, setContextMenu] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editLineType, setEditLineType] = useState(null);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  // The Save checkmark opens this card first: the payload is captured from the
  // draft before the card opens, so cancelling the card returns to the same row.
  const [saveConfirm, setSaveConfirm] = useState(null);
  const [saveReason, setSaveReason] = useState("");
  const [saveError, setSaveError] = useState("");
  const [newDraft, setNewDraft] = useState(null);
  const [newErrors, setNewErrors] = useState({});
  const [savingNew, setSavingNew] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [particularModalFor, setParticularModalFor] = useState(null);
  // The leave-date popover is anchored to the icon that opened it, exactly like
  // the covered-period popup.
  const [particularAnchor, setParticularAnchor] = useState(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef(null);

  useContextMenuDismiss(Boolean(contextMenu), menuRef, () =>
    setContextMenu(null),
  );

  useEffect(() => {
    if (particularModalFor === "edit" && !draft) setParticularModalFor(null);
    if (particularModalFor === "new" && !newDraft) setParticularModalFor(null);
  }, [draft, newDraft, particularModalFor]);
  const newRowRef = useRef(null);
  const handledRequest = useRef(newRowRequest);

  // The table behaves like a live spreadsheet: an open draft is merged onto
  // its saved record, the PARTICULARS counts feed the matching absences and
  // every balance is re-derived from the preceding row's balance.
  const startBalances = useMemo(
    () =>
      openingBalance
        ? { vl: toNum(openingBalance.vl), sl: toNum(openingBalance.sl) }
        : ledgerStartBalances(records),
    [openingBalance, records]
  );
  // Monetization rows are ledger entries too, but they are shown at the very end
  // of the table (after the December row) regardless of their reporting period.
  const monetizationLast = (list) =>
    [...(Array.isArray(list) ? list : [])].sort(
      (a, b) =>
        (a?.particulars === "Monetization" ? 1 : 0) -
        (b?.particulars === "Monetization" ? 1 : 0)
    );
  const displayRecords = useMemo(() => {
    if (!draft || editingId === null) return projectLedger(monetizationLast(records), startBalances);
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
              PARTICULARS_FIELDS.map(({ key }) => {
                if (key === "othersDays") {
                  const label = remarksText(draft[key]);
                  if (!label) return [key, null];
                  const number = draft.othersNumber;
                  const prefix =
                    number === "" || number === null || number === undefined
                      ? ""
                      : `${Number(number).toFixed(3).replace(/\.0+$/, "")} `;
                  return [key, `${prefix}${label}`.trim().toUpperCase()];
                }
                return [key, draft[key]];
              })
            ),
          }
    );
    return projectLedger(monetizationLast(merged), startBalances);
  }, [records, startBalances, draft, editingId, editLineType]);
  const lastBalance = displayRecords.length
    ? displayRecords[displayRecords.length - 1]
    : null;
  // A new row is projected from the balance the table currently shows.
  const runningSummary = lastBalance
    ? { vl: lastBalance.vlBalance, sl: lastBalance.slBalance }
    : summary;
  // The footer total follows the same live projection as the cards, and it also
  // reflects a row that has just been added but not yet saved.
  const totalSummary = newDraft
    ? {
        vl: projectedBalance(
          runningSummary?.vl,
          newDraft.vlEarned,
          newDraft.vlAbsWithPay
        ),
        sl: projectedBalance(
          runningSummary?.sl,
          newDraft.slEarned,
          newDraft.slAbsWithPay
        ),
      }
    : runningSummary;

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
    // Keep the menu fully inside the viewport: measure it once rendered and
    // nudge the position if it overflows the right or bottom edge.
    const raf = requestAnimationFrame(() => {
      const el = menuRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      let nx = contextMenu.x;
      let ny = contextMenu.y;
      if (rect.right > window.innerWidth - 8) nx = Math.max(8, window.innerWidth - rect.width - 8);
      if (rect.bottom > window.innerHeight - 8) ny = Math.max(8, window.innerHeight - rect.height - 8);
      if (nx !== contextMenu.x || ny !== contextMenu.y) {
        setContextMenu((prev) => (prev ? { ...prev, x: nx, y: ny } : prev));
      }
    });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [contextMenu]);

  // The Add button in the tab header asks this table to open a blank row.
  useEffect(() => {
    if (!newRowRequest || newRowRequest === handledRequest.current) return;
    handledRequest.current = newRowRequest;
    if (readOnly || !canAddLeaveLedger) return;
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
    setSaveConfirm(null);
    setSaveReason("");
    setSaveError("");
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

  const handleContextMenu = (e, record) => {
    e.preventDefault();
    if (readOnly) return;
    if (!canEditLeaveLedger && !canDeleteLeaveLedger) return;
    if (isRowSuspensionRestricted(record)) return;
    if (editingId) return;
    const menuWidth = 220;
    const menuHeight = 260;
    let x = e.clientX;
    let y = e.clientY;
    if (x + menuWidth > window.innerWidth) x = Math.max(8, window.innerWidth - menuWidth - 8);
    if (y + menuHeight > window.innerHeight) y = Math.max(8, window.innerHeight - menuHeight - 8);
    setContextMenu({ record, x, y });
  };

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
    if (readOnly || isRowSuspensionRestricted(record)) return;
    if (!canEditLeaveLedger) return;
    if (record?.particulars === "Monetization") return;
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
      // The PARTICULARS counts are the source of truth for the matching
      // absence: typing FL/ML, VL or UT fills the Vacation Leave absence (and
      // SL the Sick Leave one), and editing that absence keeps the counts in
      // step so the same deduction is never entered twice. Others no longer
      // affects any balance.
      const activeType = editLineType || "VL";
      const linkedFields =
        activeType === "VL" ? VL_PARTICULAR_KEYS : ["slDays"];
      if (linkedFields.includes(field)) {
        const sum = linkedFields.reduce(
          (total, key) =>
            total + (key === field ? toNum(value) : toNum(previous[key])),
          0
        );
        next.absenceWithPay = String(sum);
      } else if (
        field === "absenceWithPay" &&
        linkedFields.some((key) => previous[key] !== "" && previous[key] !== null && previous[key] !== undefined)
      ) {
        const othersSum = linkedFields
          .slice(1)
          .reduce((total, key) => total + toNum(previous[key]), 0);
        next[linkedFields[0]] = String(
          Math.max(0, toNum(value) - othersSum)
        );
      }

      // Keep the saved calendar dates in step with the entered particular
      // amount: clearing an amount drops its dates, and lowering it trims any
      // excess selections so the count never exceeds the amount.
      const dateKey = field === "othersNumber" ? "othersDays" : field;
      const isParticularAmount =
        field === "othersNumber" ||
        ["vlFlDays", "slDays", "vlDays", "splDays", "wlDays", "utDays"].includes(field);
      if (isParticularAmount) {
        const nextAmount = toNum(value);
        const currentDates = Array.isArray(next.particularDates?.[dateKey])
          ? next.particularDates[dateKey]
          : [];
        if (nextAmount <= 0) {
          if (next.particularDates && Object.prototype.hasOwnProperty.call(next.particularDates, dateKey)) {
            const { [dateKey]: _removed, ...rest } = next.particularDates;
            next.particularDates = rest;
          }
        } else {
          const limit = Math.ceil(nextAmount);
          if (currentDates.length > limit) {
            next.particularDates = {
              ...(next.particularDates || {}),
              [dateKey]: currentDates.slice(0, limit),
            };
          }
        }
      }
      return next;
    });
    setErrors((previous) => {
      if (!previous[field] && !previous.balance) return previous;
      const next = { ...previous };
      delete next[field];
      delete next.balance;
      return next;
    });
  };

  // The VL balance immediately before a row decides Table III eligibility. The
  // projection includes this row, so removing its own credits and absence gives
  // the balance the row inherited.
  const vlBalanceBeforeOf = (record) => {
    const projected = displayRecords.find((row) => row.id === record?.id);
    if (!projected) return toNum(summary?.vl);
    return Number(
      (
        toNum(projected.vlBalance) -
        (toNum(projected.vlEarned) - toNum(projected.vlAbsWithPay))
      ).toFixed(3)
    );
  };

  // A new covered period rewrites the ledger month and fills the earned credit
  // from Table III (or the existing monthly credit while VL credits remain) in
  // every earned field the row owns: both VL and SL on a new row, the edited
  // line otherwise. Each line is its own ledger row, so the credit is never
  // counted twice for one leave type.
  const applyRange = (previous, patch, { vlBalanceBefore, earnedKeys = [] }) => {
    const next = { ...previous, ...patch };
    if (patch.startDate) {
      const month = rangeMonth(patch.startDate);
      if (month) next.period = month;
    }
    const computed = computeLeaveCredit({
      startDate: next.startDate,
      endDate: next.endDate,
      daysPresent: next.daysPresent,
      vlBalanceBefore,
    });
    const hasRange = Boolean(next.startDate && next.endDate);
    if (hasRange) {
      if (computed.vlEarned !== null) {
        const value = String(computed.vlEarned);
        for (const key of earnedKeys) next[key] = value;
      } else {
        // An incomplete/invalid covered period clears any credit the picker
        // had calculated, so VL and SL earned never keep a stale figure.
        for (const key of earnedKeys) next[key] = "";
      }
    }
    return next;
  };

  const updateDraftRange = (patch) => {
    setDraft((previous) =>
      applyRange(previous, patch, {
        vlBalanceBefore: vlBalanceBeforeOf({ id: editingId }),
        earnedKeys: ["earned"],
      })
    );
    setErrors((previous) => {
      const next = { ...previous };
      delete next.startDate;
      delete next.daysPresent;
      delete next.period;
      return next;
    });
  };

  const updateNewRange = (patch) => {
    setNewDraft((previous) =>
      applyRange(previous, patch, {
        vlBalanceBefore: runningSummary?.vl,
        earnedKeys: ["vlEarned", "slEarned"],
      })
    );
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next.startDate;
      delete next.daysPresent;
      delete next.period;
      delete next.values;
      return next;
    });
  };

  const openSaveConfirm = (record) => {
    if (readOnly || !canEditLeaveLedger) return;
    if (isRowSuspensionRestricted(record)) return;
    if (saving || !draft) return;
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      showError(Object.values(nextErrors)[0], { key: "leave" });
      return;
    }

    // The same covered period must never be credited twice for one employee.
    if (
      hasDaysPresent(draft.daysPresent) &&
      overlapsCreditedPeriod(records, record.id, draft.startDate, draft.endDate)
    ) {
      const message =
        "This covered period overlaps an existing credited period for this employee.";
      setErrors({ startDate: message });
      showError(message, { key: "leave" });
      return;
    }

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
      if (type === activeType) return toNum(draft.absenceWithPay);
      if (type === "VL") {
        return Math.max(
          storedAbsence("VL"),
          toNum(draft.vlFlDays) + toNum(draft.vlDays) + toNum(draft.utDays)
        );
      }
      const days = draft[PARTICULAR_KEY[type]];
      if (days !== null && days !== undefined && days !== "") return toNum(days);
      return storedAbsence(type);
    };
    // A blank date is saved as blank: the reporting month comes from the Period
    // dropdown and nothing is auto-filled with today's date.
    const shared = {
      particulars: draft.particulars.trim(),
      referenceNumber: draft.reference.trim(),
      effectiveDate: typedDate(draft.startDate),
      period: draft.period,
      periodStart: typedDate(draft.startDate),
      periodEnd: typedDate(draft.endDate),
      daysPresent: hasDaysPresent(draft.daysPresent)
        ? toNum(draft.daysPresent)
        : null,
      attendanceReference: hasDaysPresent(draft.daysPresent)
        ? ATTENDANCE_REFERENCE
        : null,
          ...Object.fromEntries(
      PARTICULARS_FIELDS.map(({ key, text }) => {
        if (key === "othersDays") {
          const label = remarksText(draft[key]);
          if (!label) return [key, null];
          const number = draft.othersNumber;
          const prefix =
            number === "" || number === null || number === undefined
              ? ""
              : `${Number(number).toFixed(3).replace(/\.0+$/, "")} `;
          return [key, `${prefix}${label}`.trim().toUpperCase()];
        }
        return [
          key,
          text
            ? remarksText(draft[key])
            : draft[key] === ""
              ? null
              : toNum(draft[key]),
        ];
      })
    ),
      particularDates: draft.particularDates || {},
      particularRemarks: draft.particularRemarks || {},
    };
    const activePayload = {
      ...shared,
      leaveType: activeType,
      ledgerId: lineId(savedRecord, activeType),
      earned: toNum(draft.earned),
      absenceWithPay: derivedAbsence(activeType),
      absenceWithoutPay: remarksText(draft.absenceWithoutPay),
    };
    // A grouped row shares one PARTICULARS block, so a count typed for the
    // other leave type must be written to that line as well. Otherwise the
    // stored absence (and the server balance) would disagree with the preview,
    // and the deduction would look doubled on the next load.
    // The earned credit is the same for both leave types: a grouped row's other
    // line always receives the value being saved (the covered-period credit, or
    // the earned figure on the row), so VL and SL never disagree.
    const creditEarned = toNum(draft.earned) > 0 ? toNum(draft.earned) : null;
    const siblingEarned = (type) =>
      toNum(type === "VL" ? savedRecord.vlEarned : savedRecord.slEarned);
    const mirrorEarned = (type) =>
      creditEarned !== null && Math.abs(creditEarned - siblingEarned(type)) > 0.0005;

    const extraPayloads = (savedRecord.transactions || [])
      .filter((line) => line.leaveType !== activeType)
      .filter(
        (line) =>
          derivedAbsence(line.leaveType) !== storedAbsence(line.leaveType) ||
          mirrorEarned(line.leaveType)
      )
      .map((line) => ({
        ...shared,
        leaveType: line.leaveType,
        ledgerId: line.leaveLedgerId,
        earned: mirrorEarned(line.leaveType)
          ? creditEarned
          : siblingEarned(line.leaveType),
        absenceWithPay: derivedAbsence(line.leaveType),
        absenceWithoutPay: remarksText(
          line.leaveType === "VL" ? savedRecord.vlAbsWithoutPay : savedRecord.slAbsWithoutPay
        ),
      }));

    // The corrected deduction is checked against the credits this row actually
    // has (its projected balance), so a balance may reach zero but never go
    // below it. The server re-checks the same rule from the stored rows.
    const projectedRow = displayRecords.find((row) => row.id === record.id);
    if (projectedRow) {
      const balanceKey = activeType === "SL" ? "slBalance" : "vlBalance";
      const projected = toNum(projectedRow[balanceKey]);
      if (projected < 0) {
        const available = Number(
          (projected - (toNum(draft.earned) - derivedAbsence(activeType))).toFixed(3)
        );
        const label = activeType === "SL" ? "Sick Leave" : "Vacation Leave";
        const message = `Insufficient ${label} balance. Available credits: ${available.toFixed(3)} days.`;
        const field = activeType === "SL" ? "slAbsWithPay" : "vlAbsWithPay";
        setErrors({ balance: message, [field]: message });
        showError(message, { key: "leave" });
        return;
      }
    }

    setSaveConfirm({
      recordId: record.id,
      payloads: extraPayloads.length ? [activePayload, ...extraPayloads] : activePayload,
    });
    setSaveReason("");
    setSaveError("");
  };

  const cancelSaveConfirm = () => {
    if (saving) return;
    setSaveConfirm(null);
    setSaveReason("");
    setSaveError("");
  };

  const confirmSave = async () => {
    if (saving || !saveConfirm) return;
    const reason = saveReason.trim();
    if (reason.length < 5) {
      setSaveError("Enter a reason of at least 5 characters.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const { payloads } = saveConfirm;
      await onSaveEdit?.(
        saveConfirm.recordId,
        Array.isArray(payloads)
          ? payloads.map((payload) => ({ ...payload, reason }))
          : { ...payloads, reason }
      );
      setSaveConfirm(null);
      setSaveReason("");
      cancelEdit();
    } catch (err) {
      // Keep the card and the typed reason so the user can retry.
      const message = err?.message || "Failed to save the leave ledger entry.";
      const field = errorFieldForMessage(message);
      showError(message, { key: "leave" });
      setSaveError(message);
      if (field) setErrors((previous) => ({ ...previous, [field]: message }));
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
    if (readOnly || isRowSuspensionRestricted(record)) return;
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
    if (readOnly || suspensionRestricted) return;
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
      // A new row follows the same mapping as an edited one: FL/ML, VL and UT
      // fill the VL absence and SL the SL absence, without entering the days
      // twice. Others no longer affects any balance.
      if (field === "vlFlDays" || field === "vlDays" || field === "utDays") {
        next.vlAbsWithPay = String(
          toNum(next.vlFlDays) + toNum(next.vlDays) + toNum(next.utDays)
        );
      }
      if (field === "slDays") next.slAbsWithPay = value;
      if (
        field === "vlAbsWithPay" &&
        (previous.vlFlDays !== "" || previous.vlDays !== "" || previous.utDays !== "")
      ) {
        next.vlFlDays = String(
          Math.max(
            0,
            toNum(value) - toNum(previous.vlDays) - toNum(previous.utDays)
          )
        );
      }
      if (field === "slAbsWithPay" && previous.slDays !== "") {
        next.slDays = value;
      }

      const newDateKey = field === "othersNumber" ? "othersDays" : field;
      const isNewParticularAmount =
        field === "othersNumber" ||
        ["vlFlDays", "slDays", "vlDays", "splDays", "wlDays", "utDays"].includes(field);
      if (isNewParticularAmount) {
        const nextAmount = toNum(value);
        const currentDates = Array.isArray(next.particularDates?.[newDateKey])
          ? next.particularDates[newDateKey]
          : [];
        if (nextAmount <= 0) {
          if (next.particularDates && Object.prototype.hasOwnProperty.call(next.particularDates, newDateKey)) {
            const { [newDateKey]: _removed, ...rest } = next.particularDates;
            next.particularDates = rest;
          }
        } else {
          const limit = Math.ceil(nextAmount);
          if (currentDates.length > limit) {
            next.particularDates = {
              ...(next.particularDates || {}),
              [newDateKey]: currentDates.slice(0, limit),
            };
          }
        }
      }
      return next;
    });
    setNewErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      delete next.balance;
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

  const handleSaveNew = async () => {
    if (readOnly || !canAddLeaveLedger) return;
    if (suspensionRestricted && isRowSuspensionRestricted({ period: newDraft?.period, periodStart: newDraft?.startDate, periodEnd: newDraft?.endDate })) {
      showError("Action unavailable: This employee is currently under suspension.", { key: "leave" });
      return;
    }
    if (savingNew || !newDraft || !onCreate) return;
    const nextErrors = validateNewDraft(newDraft);
    setNewErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      showError(
        nextErrors.values || Object.values(nextErrors)[0],
        { key: "leave" }
      );
      return;
    }

    // A credited range may not overlap one the employee already holds.
    if (
      hasDaysPresent(newDraft.daysPresent) &&
      overlapsCreditedPeriod(
        records,
        null,
        newDraft.startDate,
        newDraft.endDate
      )
    ) {
      const message =
        "This covered period overlaps an existing credited period for this employee.";
      setNewErrors((previous) => ({ ...previous, startDate: message }));
      showError(message, { key: "leave" });
      return;
    }

    // Neither balance may end up below zero; the check runs per leave type and
    // the server applies the same rule to the stored rows.
    const lines = newRowLines(newDraft);
    const projected = (line, base) =>
      line ? Number((toNum(base) + line.earned - line.absenceWithPay).toFixed(3)) : 0;
    const vlLine = lines.find((line) => line.leaveType === "VL");
    const slLine = lines.find((line) => line.leaveType === "SL");
    const balanceError =
      (vlLine && projected(vlLine, runningSummary?.vl) < 0
        ? `Insufficient Vacation Leave balance. Available credits: ${toNum(runningSummary?.vl).toFixed(3)} days.`
        : null) ||
      (slLine && projected(slLine, runningSummary?.sl) < 0
        ? `Insufficient Sick Leave balance. Available credits: ${toNum(runningSummary?.sl).toFixed(3)} days.`
        : null);
    if (balanceError) {
      const field = balanceError.includes("Vacation")
        ? "vlAbsWithPay"
        : "slAbsWithPay";
      setNewErrors((previous) => ({
        ...previous,
        balance: balanceError,
        [field]: balanceError,
      }));
      showError(balanceError, { key: "leave" });
      return;
    }

    setSavingNew(true);
    try {
      // The table no longer has a description cell, so the PARTICULARS block
      // itself describes the entry.
      const particulars =
        PARTICULARS_FIELDS
          .filter(({ key, text }) =>
            text
              ? remarksText(newDraft[key]) !== null
              : newDraft[key] !== "" && Number(newDraft[key]) !== 0
          )
          .map(({ key, label, text }) =>
            text
              ? `${label} ${newDraft.othersNumber ? `${Number(newDraft.othersNumber).toFixed(3)} ` : ""}${remarksText(newDraft[key])}`
              : `${label} ${Number(newDraft[key]).toFixed(3)}`
          )
          .join(", ") || "Leave ledger entry";
      await onCreate({
        effectiveDate: typedDate(newDraft.startDate),
        period: newDraft.period,
        periodStart: typedDate(newDraft.startDate),
        periodEnd: typedDate(newDraft.endDate),
        daysPresent: hasDaysPresent(newDraft.daysPresent)
          ? toNum(newDraft.daysPresent)
          : null,
        attendanceReference: hasDaysPresent(newDraft.daysPresent)
          ? ATTENDANCE_REFERENCE
          : null,
        particulars,
        referenceNumber: newDraft.reference.trim(),
        // The row has no separate reason field; the server requires one for
        // credit-only (adjustment) lines, so the particulars explain it.
        reason: particulars,
        lines,
        ...Object.fromEntries(
          PARTICULARS_FIELDS.map(({ key, text }) => {
            if (key === "othersDays") {
              const label = remarksText(newDraft[key]);
              if (!label) return [key, null];
              const number = newDraft.othersNumber;
              const prefix =
                number === "" || number === null || number === undefined
                  ? ""
                  : `${Number(number).toFixed(3).replace(/\.0+$/, "")} `;
              return [key, `${prefix}${label}`.trim().toUpperCase()];
            }
            return [
              key,
              text
                ? remarksText(newDraft[key])
                : newDraft[key] === ""
                  ? null
                  : toNum(newDraft[key]),
            ];
          })
        ),
        particularDates: newDraft.particularDates || {},
        particularRemarks: newDraft.particularRemarks || {},
      });
      setNewDraft(null);
      setNewErrors({});
    } catch (err) {
      // Keep the row and everything typed into it so the user can retry.
      const message = err?.message || "Failed to save the leave ledger entry.";
      const field = errorFieldForMessage(message);
      showError(message, { key: "leave" });
      setNewErrors((previous) =>
        field ? { ...previous, [field]: message } : previous
      );
    } finally {
      setSavingNew(false);
    }
  };

  // ABS UND W/O PAY is shown exactly as stored: a number, a remark, or blank.
  const remarksCell = (record, field, leaveType, display) => {
    const editing = editingId === record.id && editLineType === leaveType;
    if (!editing) {
      return <td className="leave-num leave-num--text">{display}</td>;
    }
    return (
      <td className="leave-num leave-num--text">
        <div className="leave-inline-cell">
          <input
            type="text"
            maxLength={MAX_FREE_TEXT}
            className={
              errors[field]
                ? "leave-inline-input leave-inline-input--text leave-inline-input--invalid"
                : "leave-inline-input leave-inline-input--text"
            }
            value={draft[field]}
            disabled={saving}
            aria-label={`${leaveType} absence without pay`}
            placeholder=""
            onChange={(event) => updateField(field, event.target.value)}
          />

        </div>
      </td>
    );
  };

  // The earned credit is the same for both leave types, so while a row is being
  // edited its other earned cell shows the value that is about to be saved.
  const earnedMirror = (record) => {
    if (editingId !== record.id || !draft) return null;
    if (String(draft.earned ?? "").trim() === "") return null;
    const value = Number(draft.earned);
    return Number.isFinite(value) ? value.toFixed(2) : null;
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
          <col className="leave-col-part-vl" />
          <col className="leave-col-part-spl" />
          <col className="leave-col-part-wl" />
          <col className="leave-col-part-ut" />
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
            <th colSpan={7} className="leave-colgroup">Particulars</th>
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
          {openingBalance && (
            <tr className="leave-total-row leave-opening-row">
              <td />
              <td colSpan={7} className="leave-total-label">
                 Balance 
              </td>
              <td />
              <td />
              <td className="leave-num leave-balance leave-balance--vl">
                {Number(openingBalance.vl ?? 0)
                  .toFixed(3)
                  .replace(/\.0+$/, "")}
              </td>
              <td />
              <td />
              <td />
              <td className="leave-num leave-balance leave-balance--sl">
                {Number(openingBalance.sl ?? 0)
                  .toFixed(3)
                  .replace(/\.0+$/, "")}
              </td>
              <td />
              <td />
              <td />
            </tr>
          )}
          {displayRecords.map((record) => {
            const isEditing = editingId === record.id;
            // A monetization only touches one leave type, so the other type's
            // columns stay blank instead of repeating its running balance.
            const monetized =
              record.particulars === "Monetization"
                ? record.leaveType === "SL" || Number(record.slAbsWithPay) > 0
                  ? "SL"
                  : "VL"
                : null;

            return (
              <tr key={record.id}
                  className={
                    isEditing
                      ? "service-record-editing"
                      : contextMenu && contextMenu.record === record
                        ? "leave-context-target"
                        : undefined
                  }
                  onContextMenu={(event) => handleContextMenu(event, record)}
                >
                  <td className="leave-period">
                    {isEditing ? (
                      <div className="leave-inline-cell">
                        
                        {/* The covered period is filed under this month, so the
                            range that drives the credit - and the ledger month -
                            lives here. */}
                        <LeaveDateRangePicker
                          employeeId={employeeId}
                          attendanceRows={records}
                          startDate={draft.startDate}
                          endDate={draft.endDate}
                          daysPresent={draft.daysPresent}
                          monthHint={draft.period}
                          vlBalanceBefore={vlBalanceBeforeOf(record)}
                          disabled={saving}
                          error={errors.startDate}
                          daysPresentInvalid={errors.daysPresent}
                          onChange={updateDraftRange}
                        />
                      </div>
                    ) : (
                      // One consolidated label with the full month name: the
                      // separate month heading above the range was a duplicate.
                      // Monetization rows carry their title in the Period cell
                      // instead of a reporting month.
                      <div className="leave-period-display">
                        {record.particulars === "Monetization"
                          ? ""
                          : record.periodStart && record.periodEnd
                            ? fullRangeLabel(record.periodStart, record.periodEnd)
                            : formatMonthName(record.effectiveDate || record.period)}
                      </div>
                    )}
                  </td>
                  {!isEditing && record.particulars === "Monetization" ? (
                    <td colSpan={7} className="leave-num leave-particulars-count" style={{ fontWeight: 700 }}>MONETIZATION</td>
                  ) : (
                    PARTICULARS_FIELDS.map(({ key, label, text }) => (
                      <td key={key} className="leave-num leave-particulars-count">
                      {isEditing ? (
                        <div className="leave-inline-cell">
                          {text ? (
                            <>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                inputMode="decimal"
                                placeholder="0"
                                className={
                                  errors.othersNumber
                                    ? "leave-inline-input leave-inline-input--invalid"
                                    : "leave-inline-input"
                                }
                                value={draft.othersNumber}
                                disabled={saving}
                                aria-label={`${label} days`}
                                onChange={(event) =>
                                  updateField("othersNumber", event.target.value)
                                }
                              />
                              <input
                                type="text"
                                maxLength={MAX_FREE_TEXT}
                                placeholder="e.g. N/A"
                                className={
                                  errors[key]
                                    ? "leave-inline-input leave-inline-input--text leave-inline-input--invalid"
                                    : "leave-inline-input leave-inline-input--text"
                                }
                                value={draft[key]}
                                disabled={saving}
                                aria-label={`${label} name`}
                                onChange={(event) => updateField(key, event.target.value.toUpperCase())}
                              />
                              
                            </>
                          ) : (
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
                          )}
                          
                        </div>
                      ) : record[key] === null || record[key] === undefined ? (
                        ""
                      ) : text ? (
                        String(record[key]).toUpperCase()
                      ) : (
                        Number(record[key]).toFixed(3).replace(/\.0+$/, "")
                      )}
                    </td>
                    ))
                  )}

                  {numberCell(
                    record,
                    "earned",
                    "VL",
                    monetized === "SL" ? "" : earnedMirror(record) ?? Number(record.vlEarned || 0).toFixed(2)
                  )}
                  {numberCell(
                    record,
                    "absenceWithPay",
                    "VL",
                    monetized === "SL" ? "" : record.vlAbsWithPay ? Number(record.vlAbsWithPay).toFixed(3).replace(/\.0+$/, "") : ""
                  )}
                  <td className="leave-num leave-balance leave-balance--vl">
                    {monetized === "SL" ? "" : Number(record.vlBalance || 0).toFixed(3).replace(/\.0+$/, "")}
                  </td>
                  {remarksCell(
                    record,
                    "absenceWithoutPay",
                    "VL",
                    monetized === "SL" || monetizationReasonInAction(record)
                      ? ""
                      : record.vlAbsWithoutPay ?? ""
                  )}

                  {numberCell(
                    record,
                    "earned",
                    "SL",
                    monetized === "VL" ? "" : earnedMirror(record) ?? Number(record.slEarned || 0).toFixed(2)
                  )}
                  {numberCell(
                    record,
                    "absenceWithPay",
                    "SL",
                    monetized === "VL" ? "" : record.slAbsWithPay ? Number(record.slAbsWithPay).toFixed(3).replace(/\.0+$/, "") : ""
                  )}
                  <td className="leave-num leave-balance leave-balance--sl">
                    {monetized === "VL" ? "" : Number(record.slBalance || 0).toFixed(3).replace(/\.0+$/, "")}
                  </td>
                  {remarksCell(
                    record,
                    "absenceWithoutPay",
                    "SL",
                    monetized === "VL" || monetizationReasonInAction(record)
                      ? ""
                      : record.slAbsWithoutPay ?? ""
                  )}

                  <td className="leave-date leave-date-action">
                    {isEditing ? (
                      <LeaveDatesSummary
                        dates={draft.particularDates}
                        remarks={draft.particularRemarks}
                        disabled={saving}
                        onOpen={(anchor) => {
                          setParticularAnchor(anchor);
                          setParticularModalFor("edit");
                        }}
                      />
                    ) : (
                      <>
                        {/* The covered period lives in the Period column, so a
                            single legacy date is only shown when no range is
                            stored (nothing is lost). */}
                        {!record.periodStart && record.effectiveDate ? (
                          <span className="leave-date-action__date">
                            {formatDisplayDate(record.effectiveDate)}
                          </span>
                        ) : null}
                        {/* A large monetization's written reason explains the
                            action, so it reads beside its date here instead of
                            under ABS UND W/O PAY. */}
                        {monetizationReasonInAction(record) ? (
                          <span className="leave-date-action__ref">
                            {monetizationReasonOf(record)}
                          </span>
                        ) : null}
                        <span className="leave-date-action__ref">
                          {record.reference || ""}
                        </span>
                        <LeaveDatesSummary
                          dates={record.particularDates}
                          remarks={record.particularRemarks}
                        />
                      </>
                    )}
                  </td>

                  <td className="service-record-actions leave-actions">
                    {isEditing ? (
                      <div className="service-record-edit-actions">
                        <button
                          type="button"
                          className="service-action-save"
                          onClick={() => openSaveConfirm(record)}
                          disabled={saving || writeRestricted || (editingId && isRowSuspensionRestricted(records.find((r) => r.id === editingId)))}
                          title={editingId && isRowSuspensionRestricted(records.find((r) => r.id === editingId))
                            ? "Action unavailable: This employee is currently under suspension."
                            : "Save changes"}
                          aria-label="Save changes"
                        >
                          <Check size={16} />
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
            );
          })}

          {newDraft && (
            <NewLedgerRow
              employeeId={employeeId}
              attendanceRows={records}
              rowRef={newRowRef}
              draft={newDraft}
              errors={newErrors}
              saving={savingNew}
              writeRestricted={suspensionRestricted && isRowSuspensionRestricted({ period: newDraft?.period, periodStart: newDraft?.startDate, periodEnd: newDraft?.endDate })}
              summary={runningSummary}
              onChange={updateNewField}
              onRangeChange={updateNewRange}
              onSave={handleSaveNew}
              onCancel={cancelNewRow}
              onOpenLeaveDates={(anchor) => {
                setParticularAnchor(anchor);
                setParticularModalFor("new");
              }}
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
        <tfoot>
          <tr className="leave-total-row">
            <td colSpan={10} className="leave-total-label">
              TOTAL BALANCE
            </td>
            <td className="leave-num leave-balance leave-balance--vl">
              {Number(totalSummary?.vl ?? runningSummary?.vl ?? summary?.vl ?? 0)
                .toFixed(3)
                .replace(/\.0+$/, "")}
            </td>
            {/* Keep the SL figure under its own Balance column, not ABS UND W/O PAY. */}
            <td colSpan={3} />
            <td className="leave-num leave-balance leave-balance--sl">
              {Number(totalSummary?.sl ?? runningSummary?.sl ?? summary?.sl ?? 0)
                .toFixed(3)
                .replace(/\.0+$/, "")}
            </td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>

      {newDraft && newErrors.balance && (
        <p className="leave-inline-error leave-inline-error--block">
          {newErrors.balance}
        </p>
      )}

      {contextMenu && (
        <div
          ref={menuRef}
          className="employee-context-menu"
          style={{ position: "fixed", left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Viewing is read-only, so it stays open when writes are locked by
              readOnly, suspension or an open edit. */}
          <button type="button" onClick={() => { onRowAction("view", contextMenu.record); setContextMenu(null); }}>
            <span className="context-menu-icon"><Eye size={15} /></span>
            <span>View Record</span>
          </button>
          <div className="context-menu-divider" />
          {/* A monthly accrual covers BOTH leave types in one entry, so it has
              no single line to edit - post an adjustment instead. */}
          <button
            type="button"
            disabled={
              (readOnly || isRowSuspensionRestricted(contextMenu.record)) ||
              contextMenu.record.transactionType === "ACCRUAL" ||
              contextMenu.record.particulars === "Monetization" ||
              Boolean(editingId) ||
              Boolean(newDraft)
            }
            title={
              isRowSuspensionRestricted(contextMenu.record)
                ? "Action unavailable: This employee is currently under suspension."
                : newDraft
                ? "Save or cancel the new row first"
                : editingId
                  ? "Save or cancel the current edit first"
                  : contextMenu.record.particulars === "Monetization"
                    ? "Monetization entries cannot be edited."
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
            disabled={(readOnly || suspensionRestricted || isRowSuspensionRestricted(contextMenu.record)) || Boolean(editingId) || Boolean(newDraft)}
            title={
              isRowSuspensionRestricted(contextMenu.record)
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
        open={Boolean(saveConfirm) && !writeRestricted}
        title="Confirm Leave Ledger Changes"
        message="Please provide a reason for making changes to this leave ledger entry."
        confirmLabel="Confirm Save"
        cancelLabel="Cancel"
        danger={false}
        busy={saving}
        onConfirm={confirmSave}
        onCancel={cancelSaveConfirm}
      >
        <label className="confirm-field">
          <span>Reason for this change <em>(required)</em></span>
          <AutoGrowTextarea
            className="confirm-textarea"
            rows={3}
            maxLength={255}
            placeholder="Enter reason for this change..."
            value={saveReason}
            onChange={(event) => {
              setSaveReason(event.target.value);
              if (saveError) setSaveError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                confirmSave();
              }
            }}
            autoFocus
          />
          <small>Minimum 5 characters.</small>
        </label>

      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget) && !(readOnly || isRowSuspensionRestricted(deleteTarget))}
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

      {particularModalFor && (
        <LeaveDateSelection
          open
          anchorEl={particularAnchor}
          onClose={() => {
            setParticularModalFor(null);
            setParticularAnchor(null);
          }}
          draft={particularModalFor === "new" ? newDraft : draft}
          onChange={particularModalFor === "new" ? updateNewField : updateField}
          disabled={particularModalFor === "new" ? savingNew : saving}
          employeeId={employeeId}
        />
      )}
    </div>
  );
}
